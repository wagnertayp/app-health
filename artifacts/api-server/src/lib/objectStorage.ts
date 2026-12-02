import { randomUUID } from "crypto";
import { Readable } from "stream";
import { File, Storage } from "@google-cloud/storage";
import { canAccessObject, getObjectAclPolicy, type ObjectAclPolicy, ObjectPermission, setObjectAclPolicy } from "./objectAcl";
import { isLocalObjectStorage } from "./local-storage";
import { externalGcsClient, externalPrivateDirectory, externalUploadUrl, isExternalGcs } from "./external-gcs";

const REPLIT_SIDECAR_ENDPOINT = "http://127.0.0.1:1106";
export const objectStorageClient = new Storage({
  credentials: {
    audience: "replit",
    subject_token_type: "access_token",
    token_url: `${REPLIT_SIDECAR_ENDPOINT}/token`,
    type: "external_account",
    credential_source: {
      url: `${REPLIT_SIDECAR_ENDPOINT}/credential`,
      format: { type: "json", subject_token_field_name: "access_token" },
    },
    universe_domain: "googleapis.com",
  },
  projectId: "",
});
export class ObjectNotFoundError extends Error {
  constructor() {
    super("Object not found");
    this.name = "ObjectNotFoundError";
    Object.setPrototypeOf(this, ObjectNotFoundError.prototype);
  }
}
export class ObjectStorageService {
  getPublicObjectSearchPaths(): Array<string> {
    // External buckets only hold private client files; never expose a public search route.
    if (isExternalGcs()) return [];
    const paths = Array.from(new Set((process.env.PUBLIC_OBJECT_SEARCH_PATHS || "").split(",").map(path => path.trim()).filter(path => path.length > 0)));
    if (!paths.length) throw new Error("PUBLIC_OBJECT_SEARCH_PATHS not set.");
    return paths;
  }
  getPrivateObjectDir(): string {
    if (isExternalGcs()) return externalPrivateDirectory();
    const dir = process.env.PRIVATE_OBJECT_DIR || "";
    if (!dir) throw new Error("PRIVATE_OBJECT_DIR not set.");
    return dir;
  }
  async searchPublicObject(filePath: string): Promise<File | null> {
    if (isLocalObjectStorage()) return null;
    for (const searchPath of this.getPublicObjectSearchPaths()) {
      const { bucketName, objectName } = parseObjectPath(`${searchPath}/${filePath}`);
      const file = (isExternalGcs() ? externalGcsClient() : objectStorageClient).bucket(bucketName).file(objectName);
      const [exists] = await file.exists();
      if (exists) return file;
    }
    return null;
  }
  async downloadObject(file: File, cacheTtlSec = 3600): Promise<Response> {
    const [metadata] = await file.getMetadata();
    const aclPolicy = await getObjectAclPolicy(file);
    const nodeStream = file.createReadStream();
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;
    const headers: Record<string, string> = {
      "Content-Type": (metadata.contentType as string) || "application/octet-stream",
      "Cache-Control": `${aclPolicy?.visibility === "public" ? "public" : "private"}, max-age=${cacheTtlSec}`,
    };
    if (metadata.size) headers["Content-Length"] = String(metadata.size);
    return new Response(webStream, { headers });
  }
  async getObjectEntityUploadURL(): Promise<string> {
    if (isLocalObjectStorage()) return `/api/storage/uploads/${randomUUID()}`;
    const { bucketName, objectName } = parseObjectPath(`${this.getPrivateObjectDir()}/uploads/${randomUUID()}`);
    return signObjectURL({ bucketName, objectName, method: "PUT", ttlSec: 900 });
  }
  async getObjectEntityFile(objectPath: string): Promise<File> {
    if (!objectPath.startsWith("/objects/")) throw new ObjectNotFoundError();
    const parts = objectPath.slice(1).split("/");
    if (parts.length < 2) throw new ObjectNotFoundError();
    const entityId = parts.slice(1).join("/");
    let entityDir = this.getPrivateObjectDir();
    if (!entityDir.endsWith("/")) entityDir = `${entityDir}/`;
    const { bucketName, objectName } = parseObjectPath(`${entityDir}${entityId}`);
    const file = (isExternalGcs() ? externalGcsClient() : objectStorageClient).bucket(bucketName).file(objectName);
    const [exists] = await file.exists();
    if (!exists) throw new ObjectNotFoundError();
    return file;
  }
  normalizeObjectEntityPath(rawPath: string): string {
    if (isLocalObjectStorage()) {
      const match = /^\/api\/storage\/uploads\/([0-9a-f-]{36})$/i.exec(rawPath);
      return match ? `/objects/uploads/${match[1]}` : rawPath;
    }
    if (!rawPath.startsWith("https://storage.googleapis.com/")) return rawPath;
    const rawObjectPath = new URL(rawPath).pathname;
    let entityDir = this.getPrivateObjectDir();
    if (!entityDir.endsWith("/")) entityDir = `${entityDir}/`;
    if (!rawObjectPath.startsWith(entityDir)) return rawObjectPath;
    return `/objects/${rawObjectPath.slice(entityDir.length)}`;
  }
  async trySetObjectEntityAclPolicy(rawPath: string, policy: ObjectAclPolicy): Promise<string> {
    const normalized = this.normalizeObjectEntityPath(rawPath);
    if (!normalized.startsWith("/")) return normalized;
    if (isLocalObjectStorage()) return normalized;
    await setObjectAclPolicy(await this.getObjectEntityFile(normalized), policy);
    return normalized;
  }
  async canAccessObjectEntity({ userId, objectFile, requestedPermission }: {
    userId?: string; objectFile: File; requestedPermission?: ObjectPermission;
  }): Promise<boolean> {
    return canAccessObject({ userId, objectFile, requestedPermission: requestedPermission ?? ObjectPermission.READ });
  }
}
function parseObjectPath(path: string): { bucketName: string; objectName: string } {
  if (!path.startsWith("/")) path = `/${path}`;
  const parts = path.split("/");
  if (parts.length < 3) throw new Error("Invalid object path");
  return { bucketName: parts[1]!, objectName: parts.slice(2).join("/") };
}
async function signObjectURL({ bucketName, objectName, method, ttlSec }: {
  bucketName: string; objectName: string; method: "GET" | "PUT" | "DELETE" | "HEAD"; ttlSec: number;
}): Promise<string> {
  if (isExternalGcs()) {
    if (method !== "PUT") throw new Error("Assinatura externa disponível apenas para envio privado.");
    return externalUploadUrl(bucketName, objectName, ttlSec);
  }
  const response = await fetch(`${REPLIT_SIDECAR_ENDPOINT}/object-storage/signed-object-url`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bucket_name: bucketName, object_name: objectName, method, expires_at: new Date(Date.now() + ttlSec * 1000).toISOString() }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Failed to sign object URL (${response.status})`);
  const result = await response.json() as { signed_url?: unknown };
  if (typeof result.signed_url !== "string") throw new Error("Storage did not return an upload URL");
  return result.signed_url;
}
