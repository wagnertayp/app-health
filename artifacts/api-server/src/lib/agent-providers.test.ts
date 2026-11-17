import test from "node:test";
import assert from "node:assert/strict";
import { testOpenAiConnection, askOpenAi } from "./agent-openai";
import { connectEvolutionInstance, testEvolutionConnection } from "./agent-evolution";

test("OpenAI connection checks and chat use mocked HTTP responses", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; authorization: string; body?: string }> = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    calls.push({ url, authorization: headers.get("authorization") ?? "", body: typeof init?.body === "string" ? init.body : undefined });
    if (url.endsWith("/models")) return new Response(JSON.stringify({ data: [] }), { status: 200 });
    return new Response(JSON.stringify({
      choices: [{ message: { content: "Resposta de teste." } }],
      usage: { prompt_tokens: 12, completion_tokens: 4 },
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;

  try {
    await testOpenAiConnection("fake-test-key");
    const result = await askOpenAi("fake-test-key", {
      identity: "Assistente", role: "Atendimento", personality: "", instructions: "",
      model: "gpt-4o-mini", temperature: 0.5, maxTokens: 150,
      capabilities: {
        autoReply: true, transcribeAudio: false, replyWithAudio: false, analyzeImages: false,
        analyzeDocuments: false, reactToMessages: false, conversationMemory: true,
        humanHandoff: true, useKnowledgeBase: false, sendFiles: false,
      },
      memoryRetentionDays: 30, instanceMode: "dedicated", evolutionBaseUrl: "",
      evolutionInstanceName: "", publicBaseUrl: "", inputCostPerMillion: 1, outputCostPerMillion: 2,
    }, [{ role: "user", content: "Mensagem de teste" }]);
    assert.equal(result.text, "Resposta de teste.");
    assert.equal(result.tokensInput, 12);
    assert.equal(result.tokensOutput, 4);
    assert.deepEqual(calls.map(call => call.url), [
      "https://api.openai.com/v1/models",
      "https://api.openai.com/v1/chat/completions",
    ]);
    assert.ok(calls.every(call => call.authorization === "Bearer fake-test-key"));
    assert.equal(calls[1]?.body?.includes("Mensagem de teste"), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Evolution connection tests never require a live provider in unit tests", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    requestedUrl = String(input);
    assert.equal(new Headers(init?.headers).get("apikey"), "fake-evolution-key");
    return new Response(JSON.stringify({ instance: { state: "open" } }), { status: 200 });
  }) as typeof fetch;
  try {
    await testEvolutionConnection({
      baseUrl: "https://evolution.example.test/",
      instanceName: "health-test",
      publicBaseUrl: "https://app.example.test",
      apiKey: "fake-evolution-key",
    });
    assert.equal(requestedUrl, "https://evolution.example.test/instance/connectionState/health-test");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Evolution creates a missing instance before requesting its QR code", async () => {
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (url.includes("connectionState")) return new Response("missing", { status: 404 });
    if (url.endsWith("/instance/create")) return new Response(JSON.stringify({ status: "created" }), { status: 201 });
    return new Response(JSON.stringify({ state: "connecting", base64: "mock-qr" }), { status: 200 });
  }) as typeof fetch;

  try {
    const result = await connectEvolutionInstance({
      baseUrl: "https://evolution.example.test",
      instanceName: "agent-test",
      publicBaseUrl: "https://app.example.test",
      apiKey: "fake-evolution-key",
    });
    assert.deepEqual(calls.map(call => call.split(" ")[0]), ["GET", "POST", "GET"]);
    assert.equal(calls[1]?.endsWith("/instance/create"), true);
    assert.equal(result.status, "connecting");
    assert.equal(result.qrCodeBase64, "mock-qr");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
