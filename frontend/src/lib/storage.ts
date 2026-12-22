import type { ProviderName } from "./api";

/** Only harmless values are kept in the browser. Never add a key or the access code here. */
const TERMS = "keyscope:terms";
const LAST = "keyscope:last";

function safely<T>(work: () => T, fallback: T): T {
  try {
    return work();
  } catch {
    return fallback; // Private windows can refuse storage. The app works without it.
  }
}

export const hasAcceptedTerms = () => safely(() => localStorage.getItem(TERMS) === "1", false);
export const rememberTerms = () => safely(() => localStorage.setItem(TERMS, "1"), undefined);

export function lastModel(): { provider: ProviderName; model: string } | undefined {
  return safely(() => {
    const saved: unknown = JSON.parse(localStorage.getItem(LAST) ?? "null");
    if (!saved || typeof saved !== "object") return undefined;
    const { provider, model } = saved as Record<string, unknown>;
    if ((provider !== "gemini" && provider !== "nvidia") || typeof model !== "string")
      return undefined;
    return { provider, model };
  }, undefined);
}
export const rememberModel = (provider: ProviderName, model: string) =>
  safely(() => localStorage.setItem(LAST, JSON.stringify({ provider, model })), undefined);
export const forgetModel = () => safely(() => localStorage.removeItem(LAST), undefined);
