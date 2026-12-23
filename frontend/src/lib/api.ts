import type { components } from "./api-types";
import type { LogEntry, ProviderCall } from "./log";

type Schemas = components["schemas"];
export type Capability = Schemas["Capability"];
export type ScanRequest = Schemas["ScanRequest"];
export type ScanResult = Schemas["ScanResponse"];
export type TextResult = Schemas["TextResponse"];
export type ImageResult = Schemas["ImageResponse"];
export type AnyResult = Schemas["AnyResponse"];
export type AudioResult = Schemas["AudioResponse"];
export type ModelItem = Schemas["ModelItem"];
export type Voice = NonNullable<Schemas["SpeechRequest"]["voice"]>;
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

let onLog: (entry: LogEntry) => void = () => {};
let entries = 0;
export const watchLog = (listener: (entry: LogEntry) => void) => {
  onLog = listener;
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

interface Options {
  signal?: AbortSignal;
  code?: string;
}
interface Seen {
  status: number | null;
  calls: ProviderCall[];
}

/** Sends one request and notes how it went. What was typed as key or code is never noted. */
async function post<T>(path: string, body: unknown, options: Options = {}): Promise<T> {
  const time = new Date().toLocaleTimeString("en-GB");
  const started = performance.now();
  const seen: Seen = { status: null, calls: [] };
  const note = (code: string, message = "") =>
    onLog({
      id: ++entries,
      time,
      path: `/api/v1/${path}`,
      code,
      message,
      ms: Math.round(performance.now() - started),
      ...seen,
    });
  try {
    const result = await send<T>(path, body, options, seen);
    note("ok");
    return result;
  } catch (error) {
    if (isCancelled(error)) note("cancelled", "You cancelled this.");
    else {
      const failure = toApiError(error);
      note(failure.code, failure.message);
    }
    throw error;
  }
}

async function send<T>(path: string, body: unknown, options: Options, seen: Seen): Promise<T> {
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
  seen.status = reply.status;
  seen.calls = (data as Partial<Seen> | null)?.calls ?? [];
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
  chat: (body: Schemas["ChatRequest"], signal?: AbortSignal) =>
    post<TextResult>("test/chat", body, { signal }),
  vision: (body: Schemas["VisionRequest"], signal?: AbortSignal) =>
    post<TextResult>("test/vision", body, { signal }),
  image: (body: Schemas["PromptRequest"], signal?: AbortSignal) =>
    post<ImageResult>("test/image", body, { signal }),
  speech: (body: Schemas["SpeechRequest"], signal?: AbortSignal) =>
    post<AudioResult>("test/speech", body, { signal }),
  listen: (body: Schemas["ListenRequest"], signal?: AbortSignal) =>
    post<TextResult>("test/listen", body, { signal }),
  any: (body: Schemas["AnyRequest"], signal?: AbortSignal) =>
    post<AnyResult>("test/any", body, { signal }),
  models: (body: Schemas["KeyRequest"], signal?: AbortSignal) =>
    post<Schemas["ModelsResponse"]>("models", body, { signal }),
  access: (code: string) => post<Schemas["AccessResponse"]>("access", {}, { code }),
  judge: (body: Schemas["JudgeRequest"], code: string, signal?: AbortSignal) =>
    post<JudgeResult>("judge", body, { code, signal }),
  helper: (question: string, code: string, signal?: AbortSignal) =>
    post<Schemas["HelperResponse"]>("helper", { question }, { code, signal }),
};
