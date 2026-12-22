import type { components } from "./api-types";

type Schemas = components["schemas"];
export type Capability = Schemas["Capability"];
export type ScanRequest = Schemas["ScanRequest"];
export type ScanResult = Schemas["ScanResponse"];
export type TextResult = Schemas["TextResponse"];
export type ImageResult = Schemas["ImageResponse"];
export type JudgeResult = Schemas["JudgeResponse"];
export type ProviderName = ScanRequest["provider"];

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const isCancelled = (error: unknown) =>
  error instanceof DOMException && error.name === "AbortError";

export function toApiError(error: unknown): ApiError {
  return error instanceof ApiError
    ? error
    : new ApiError("internal", "Something went wrong. Try again.");
}

const UNREACHABLE = "The Keyscope server cannot be reached. Check your connection and try again.";

/* The free server sleeps after about 15 quiet minutes. Before a call that follows a long pause,
   /health is asked until it answers. Only /health is ever repeated: repeating a provider call
   could charge the visitor twice. */
const QUIET = 10 * 60_000;
const WAITS = [1, 2, 4, 8, 15, 20, 20, 20];
let lastContact = Date.now();
let onWaking: (waking: boolean) => void = () => {};

export const watchWaking = (listener: (waking: boolean) => void) => {
  onWaking = listener;
};
export const resetContact = (time = Date.now()) => {
  lastContact = time;
};

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new DOMException("Cancelled", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });

async function wake(signal?: AbortSignal): Promise<void> {
  if (Date.now() - lastContact < QUIET) return;
  const notice = setTimeout(() => onWaking(true), 1500);
  try {
    for (const seconds of [...WAITS, 0]) {
      signal?.throwIfAborted();
      try {
        const reply = await fetch("/health", { cache: "no-store", signal });
        if (reply.ok) {
          lastContact = Date.now();
          return;
        }
      } catch (error) {
        if (isCancelled(error)) throw error;
      }
      if (seconds) await pause(seconds * 1000, signal);
    }
    throw new ApiError("unreachable", UNREACHABLE);
  } finally {
    clearTimeout(notice);
    onWaking(false);
  }
}

async function post<T>(
  path: string,
  body: unknown,
  options: { signal?: AbortSignal; code?: string } = {},
): Promise<T> {
  // Browsers refuse other characters in a header, and the server never accepts such a code.
  if (options.code && !/^[ -~]+$/.test(options.code))
    throw new ApiError("access_denied", "That access code is not right.");
  await wake(options.signal);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.code) headers["X-Access-Code"] = options.code.trim();
  let reply: Response;
  let data: unknown;
  try {
    reply = await fetch(`/api/v1/${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
      credentials: "omit",
      cache: "no-store",
    });
    data = await reply.json().catch((error: unknown) => {
      if (isCancelled(error)) throw error;
      return null;
    });
  } catch (error) {
    if (isCancelled(error)) throw error;
    throw new ApiError("unreachable", UNREACHABLE);
  }
  if (reply.ok && data) {
    lastContact = Date.now();
    return data as T;
  }
  const problem = (data as Schemas["ErrorResponse"] | null)?.error;
  if (problem?.code) throw new ApiError(problem.code, problem.message);
  throw new ApiError("unreachable", UNREACHABLE);
}

export const api = {
  scan: (body: ScanRequest, signal?: AbortSignal) => post<ScanResult>("scan", body, { signal }),
  text: (body: Schemas["PromptRequest"], signal?: AbortSignal) =>
    post<TextResult>("test/text", body, { signal }),
  vision: (body: Schemas["VisionRequest"], signal?: AbortSignal) =>
    post<TextResult>("test/vision", body, { signal }),
  image: (body: Schemas["PromptRequest"], signal?: AbortSignal) =>
    post<ImageResult>("test/image", body, { signal }),
  access: (code: string) => post<Schemas["AccessResponse"]>("access", {}, { code }),
  judge: (body: Schemas["JudgeRequest"], code: string, signal?: AbortSignal) =>
    post<JudgeResult>("judge", body, { code, signal }),
  helper: (question: string, code: string, signal?: AbortSignal) =>
    post<Schemas["HelperResponse"]>("helper", { question }, { code, signal }),
};
