import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import type { AgentConfig } from "./agent-config";

type ChatTextPart = { type: "text"; text: string };
type ChatImagePart = { type: "image_url"; image_url: { url: string } };
export type OpenAiMessage = { role: "system" | "user" | "assistant"; content: string | Array<ChatTextPart | ChatImagePart> };
export type OpenAiResult = { text: string; tokensInput: number; tokensOutput: number };

const API_BASE = "https://api.openai.com/v1";

async function request(path: string, apiKey: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API_BASE}${path}`, {
    ...init,
    signal: AbortSignal.timeout(45_000),
    headers: { Authorization: `Bearer ${apiKey}`, ...(init.headers ?? {}) },
  });
}

async function fail(response: Response): Promise<never> {
  throw new Error(`OpenAI respondeu com o código ${response.status}. Confira a chave, o modelo e a cota da conta.`);
}

export async function testOpenAiConnection(apiKey: string): Promise<void> {
  const response = await request("/models", apiKey);
  if (!response.ok) await fail(response);
}

export async function askOpenAi(
  apiKey: string,
  config: AgentConfig,
  messages: OpenAiMessage[],
): Promise<OpenAiResult> {
  const response = await request("/chat/completions", apiKey, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: config.temperature,
      max_completion_tokens: config.maxTokens,
    }),
  });
  if (!response.ok) await fail(response);
  const data = await response.json() as {
    choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> | null } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const content = data.choices?.[0]?.message?.content;
  const text = typeof content === "string"
    ? content
    : Array.isArray(content) ? content.map(part => part.text ?? "").join("") : "";
  if (!text.trim()) throw new Error("O modelo retornou uma resposta vazia.");
  return {
    text: text.trim(),
    tokensInput: data.usage?.prompt_tokens ?? 0,
    tokensOutput: data.usage?.completion_tokens ?? 0,
  };
}

export async function transcribeAudio(apiKey: string, bytes: Buffer, mimeType: string, name: string): Promise<string> {
  const form = new FormData();
  form.append("model", "gpt-4o-mini-transcribe");
  form.append("file", new Blob([new Uint8Array(bytes)], { type: mimeType }), name);
  const response = await request("/audio/transcriptions", apiKey, { method: "POST", body: form });
  if (!response.ok) await fail(response);
  const data = await response.json() as { text?: string };
  if (!data.text?.trim()) throw new Error("O áudio não gerou uma transcrição.");
  return data.text.trim();
}

export async function synthesizeSpeech(apiKey: string, text: string): Promise<Buffer> {
  const response = await request("/audio/speech", apiKey, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "tts-1", voice: "alloy", input: text.slice(0, 4000), response_format: "mp3" }),
  });
  if (!response.ok) await fail(response);
  return Buffer.from(await response.arrayBuffer());
}

export async function extractDocumentText(bytes: Buffer, mimeType: string, name: string): Promise<string> {
  if (mimeType === "application/pdf" || name.toLowerCase().endsWith(".pdf")) {
    const parser = new PDFParse({ data: bytes });
    try {
      const result = await parser.getText();
      return result.text.slice(0, 24_000);
    } finally {
      await parser.destroy();
    }
  }
  if (
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    || name.toLowerCase().endsWith(".docx")
  ) {
    const result = await mammoth.extractRawText({ buffer: bytes });
    return result.value.slice(0, 24_000);
  }
  if (mimeType.startsWith("text/") || /\.(txt|md|csv)$/i.test(name)) {
    return bytes.toString("utf8").slice(0, 24_000);
  }
  throw new Error("Formato de documento não suportado. Use PDF, DOCX, TXT, Markdown ou CSV.");
}

export function imageMessageContent(text: string, bytes: Buffer, mimeType: string): OpenAiMessage["content"] {
  return [
    { type: "text", text: text || "Analise a imagem e responda ao contato." },
    { type: "image_url", image_url: { url: `data:${mimeType};base64,${bytes.toString("base64")}` } },
  ];
}
