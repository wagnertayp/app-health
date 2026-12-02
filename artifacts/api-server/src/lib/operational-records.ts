import type { ModuleRecord } from "@workspace/api-zod";

const metadataKeys: Record<string, readonly string[]> = {
  leads: ["email", "phone", "document", "source", "interactions"],
  projects: ["tasks", "progress"],
  appointments: ["responsiblePhotoPath", "participants", "bookingSlotId", "location", "meetingUrl", "type", "color", "channel", "reminder"],
  hours: ["projectId", "startedAt", "endedAt", "durationMinutes", "minutes", "activityType"],
};
export function operationalMetadata(kind: string, metadata: Record<string, unknown>): Record<string, unknown> {
  const keys = metadataKeys[kind] ?? [];
  return Object.fromEntries(Object.entries(metadata).filter(([key]) => keys.includes(key)));
}
export function mergeOperationalMetadata(kind: string, incoming: Record<string, unknown>, previous: Record<string, unknown> = {}) {
  const hidden = Object.fromEntries(Object.entries(previous).filter(([key]) => !metadataKeys[kind]?.includes(key)));
  return { ...hidden, ...operationalMetadata(kind, incoming) };
}
export function operationalRecord(row: ModuleRecord): ModuleRecord {
  return { ...row, value: row.kind === "hours" ? row.value : 0, metadata: operationalMetadata(row.kind, row.metadata) };
}
export function isConsumedHour(row: Pick<ModuleRecord, "status">) {
  return row.status !== "adicionado";
}
