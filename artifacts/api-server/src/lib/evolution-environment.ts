/** Environment defaults are restricted to the shared Evolution connection, never dedicated agents. */
export function evolutionEnvironment(scope: string, provider: string, env: NodeJS.ProcessEnv = process.env) {
  if (scope !== "shared" || provider !== "evolution") return undefined;
  return {
    baseUrl: env.EVOLUTION_API_URL?.trim() || "",
    publicBaseUrl: env.EVOLUTION_PUBLIC_BASE_URL?.trim() || "",
    apiKey: env.EVOLUTION_API_KEY?.trim() || undefined,
  };
}
