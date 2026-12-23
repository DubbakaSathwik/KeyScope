import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError, api, resetContact, watchWaking, type Capability } from "@/lib/api";
import { hideModel } from "@/lib/blind";
import { afterRun, firstOpenPage } from "@/lib/capabilities";
import { toMessages } from "@/lib/chat";
import { readFile } from "@/lib/file";
import { detectProvider } from "@/lib/provider";
import { lastModel, rememberModel } from "@/lib/storage";

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  resetContact();
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

test("provider is recognised from the key", () => {
  expect(detectProvider(" AIzaX")).toBe("gemini");
  expect(detectProvider("AQ.x")).toBe("gemini");
  expect(detectProvider("nvapi-x")).toBe("nvidia");
  expect(detectProvider("sk-x")).toBeUndefined();
});

test("model names are hidden from the judge", () => {
  const names = ["nvidia/nemotron-3.5", "Nemotron 3.5"];
  expect(hideModel("I am NEMOTRON-3.5, or nvidia/nemotron-3.5.", names)).toBe(
    "I am [model], or [model].",
  );
  expect(hideModel("nemotron-3x5", names)).toBe("nemotron-3x5");
  expect(hideModel("Same", ["", "a"])).toBe("Same");
});

const cap = (id: Capability["id"], status: Capability["status"]): Capability => ({
  id,
  status,
  reason: "",
});

test("supported pages open before untried ones", () => {
  expect(firstOpenPage([cap("text", "not_supported"), cap("imagegen", "not_verified")])).toBe(
    "imagegen",
  );
  expect(firstOpenPage([cap("vision", "not_verified"), cap("text", "supported")])).toBe("text");
  expect(firstOpenPage([cap("text", "needs_paid_plan")])).toBeUndefined();
});

test.each([
  ["ok", "supported"],
  ["needs_paid_plan", "needs_paid_plan"],
  ["unsupported", "not_supported"],
  ["provider_timeout", "not_verified"],
])("a first run that ends in %s becomes %s", (outcome, status) => {
  expect(afterRun([cap("imagegen", "not_verified")], "imagegen", outcome)[0]?.status).toBe(status);
});

test("a page that already works is not locked by one failure", () => {
  expect(afterRun([cap("text", "supported")], "text", "unsupported")[0]?.status).toBe("supported");
});

test("stored values that were tampered with are ignored", () => {
  rememberModel("gemini", "m");
  expect(lastModel()).toEqual({ provider: "gemini", model: "m" });
  for (const bad of ["{", "null", '{"provider":"x","model":"m"}', '{"provider":"gemini"}']) {
    localStorage.setItem("keyscope:last", bad);
    expect(lastModel()).toBeUndefined();
  }
});

test("pictures are checked before upload", async () => {
  expect(await readFile(new File(["x"], "a.svg", { type: "image/svg+xml" }), "image")).toMatch(
    /PNG/,
  );
  const big = new File([new Uint8Array(4 * 1024 * 1024 + 1)], "a.png", { type: "image/png" });
  expect(await readFile(big, "image")).toMatch(/4 MB/);
  expect(await readFile(new File(["hey"], "a.png", { type: "image/png" }), "image")).toMatchObject({
    base64: "aGV5",
    size: "1 KB",
  });
  // Browsers disagree about audio types, so the ending decides.
  const note = new File(["hey"], "Note.M4A", { type: "audio/x-m4a" });
  expect(await readFile(note, "audio")).toMatchObject({ type: "audio/mp4" });
  expect(await readFile(note, "image")).toMatch(/PNG/);
});

test("server errors keep their code and message", async () => {
  fetchMock.mockResolvedValue(reply(400, { error: { code: "invalid_key", message: "No." } }));
  await expect(api.access("code")).rejects.toMatchObject({ code: "invalid_key", message: "No." });
});

test("network failures and strange replies read as unreachable, and are not repeated", async () => {
  fetchMock.mockRejectedValueOnce(new TypeError("down"));
  await expect(api.access("code")).rejects.toMatchObject({ code: "unreachable" });
  fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 502 }));
  await expect(api.access("code")).rejects.toBeInstanceOf(ApiError);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test("a code with unusual characters is refused without a call", async () => {
  await expect(api.access("cöde")).rejects.toMatchObject({ code: "access_denied" });
  expect(fetchMock).not.toHaveBeenCalled();
});

test("after a long pause only /health is retried, then the call is sent once", async () => {
  vi.useFakeTimers();
  resetContact(Date.now() - 11 * 60_000);
  const seen: boolean[] = [];
  watchWaking((waking) => seen.push(waking));
  fetchMock
    .mockRejectedValueOnce(new TypeError("asleep"))
    .mockResolvedValueOnce(new Response("", { status: 503 }))
    .mockResolvedValueOnce(reply(200, { status: "ok" }))
    .mockResolvedValueOnce(reply(200, { ok: true }));
  const result = api.access("code");
  await vi.advanceTimersByTimeAsync(5000);
  await expect(result).resolves.toEqual({ ok: true });
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    "/health",
    "/health",
    "/health",
    "/api/v1/access",
  ]);
  expect(seen).toEqual([true, false]);
});

test("waking gives up with a clear error", async () => {
  vi.useFakeTimers();
  resetContact(0);
  fetchMock.mockRejectedValue(new TypeError("asleep"));
  const result = expect(api.access("code")).rejects.toMatchObject({ code: "unreachable" });
  await vi.advanceTimersByTimeAsync(120_000);
  await result;
  expect(fetchMock.mock.calls.every(([url]) => url === "/health")).toBe(true);
});

test("a long conversation leaves out its oldest turns and stays within the server limits", () => {
  const turn = (size: number) => ({
    question: "q",
    answer: "a".repeat(size),
    truncated: false,
    ms: 1,
  });
  const many = toMessages(
    Array.from({ length: 25 }, () => turn(10)),
    "Last",
  );
  expect([many.messages.length, many.dropped]).toEqual([41, 5]);
  const large = toMessages([turn(50_000), turn(50_000), turn(50_000)], "Last");
  expect([large.messages.length, large.dropped]).toEqual([3, 2]);
  expect(large.messages[0]?.role).toBe("user");
  expect(large.messages.at(-1)).toEqual({ role: "user", text: "Last" });
});
