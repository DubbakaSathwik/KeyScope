import type { ProviderName } from "./api";

export const PROVIDER_LABEL: Record<ProviderName, string> = { gemini: "Gemini", nvidia: "NVIDIA" };

/** Guess the provider from how the key starts. Unknown keys need a manual choice. */
export function detectProvider(key: string): ProviderName | undefined {
  const start = key.trim();
  if (start.startsWith("nvapi-")) return "nvidia";
  if (start.startsWith("AIza") || start.startsWith("AQ.")) return "gemini";
  return undefined;
}
