import assert from "node:assert/strict";
import { test } from "node:test";
import { evolutionEnvironment } from "./evolution-environment";

test("Evolution environment defaults only apply to shared Evolution, never other providers or dedicated instances", () => {
  const env = { EVOLUTION_API_URL: " https://evolution.example.test/ ", EVOLUTION_PUBLIC_BASE_URL: " https://app.example.test ", EVOLUTION_API_KEY: " fake-test-key " };
  assert.deepEqual(evolutionEnvironment("shared", "evolution", env), {
    baseUrl: "https://evolution.example.test/", publicBaseUrl: "https://app.example.test", apiKey: "fake-test-key",
  });
  assert.equal(evolutionEnvironment("agent:dedicated", "evolution", env), undefined);
  assert.equal(evolutionEnvironment("shared", "openai", env), undefined);
  assert.deepEqual(evolutionEnvironment("shared", "evolution", {}), { baseUrl: "", publicBaseUrl: "", apiKey: undefined });
});
