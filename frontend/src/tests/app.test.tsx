import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "@/components/App";
import { resetContact } from "@/lib/api";

type Handler = (body: Record<string, unknown>, headers: Record<string, string>) => unknown;
let routes: Record<string, Handler>;
let calls: { path: string; body: Record<string, unknown> }[];

const KEY = "AIza-test-key-value";
const LATER = ["videogen", "videoan", "audio", "pdf", "tools"];
const scanned = (text: string, vision: string, imagegen: string) => ({
  provider: "gemini",
  model: "gemini-demo",
  display_name: "Gemini Demo",
  capabilities: [
    { id: "text", status: text, reason: "Reason one." },
    { id: "chat", status: text, reason: "Reason one." },
    { id: "vision", status: vision, reason: "Reason two." },
    { id: "imagegen", status: imagegen, reason: "Not tried yet." },
    ...LATER.map((id) => ({ id, status: "coming_later", reason: "Later." })),
  ],
});
const fail = (code: string, message: string) => ({ fail: { error: { code, message } } });

beforeEach(() => {
  calls = [];
  routes = {
    scan: () => scanned("supported", "supported", "not_supported"),
    "test/text": () => ({ text: "I am gemini-demo: hi", truncated: false, elapsed_ms: 1234 }),
    access: (_, headers) =>
      headers["X-Access-Code"] === "right-code"
        ? { ok: true }
        : fail("access_denied", "Wrong code."),
    judge: () => ({
      scores: [
        { name: "Accuracy", value: 8 },
        { name: "Clarity", value: 9 },
        { name: "Follows instructions", value: 7 },
      ],
      comment: "Fine.",
    }),
    helper: () => ({ answer: "See the pricing page." }),
  };
  resetContact();
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.replace("/api/v1/", "");
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ path, body });
    const result = routes[path]?.(body, init.headers as Record<string, string>);
    if (result instanceof Promise) return result as Promise<Response>;
    const failed = (result as { fail?: unknown }).fail;
    return new Response(JSON.stringify(failed ?? result), { status: failed ? 400 : 200 });
  });
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "");
});
afterEach(cleanup);

const button = (name: string | RegExp) => screen.getByRole("button", { name });

async function toSetup() {
  const user = userEvent.setup();
  render(<App />);
  await user.click(button("Open app"));
  if (screen.queryByRole("checkbox")) {
    await user.click(screen.getByRole("checkbox"));
    await user.click(button("Continue"));
  }
  return user;
}
async function toPages() {
  const user = await toSetup();
  await user.type(screen.getByLabelText("API key"), KEY);
  await user.type(screen.getByLabelText("Model name"), "gemini-demo");
  await user.click(button("Scan model"));
  await user.click(await screen.findByRole("button", { name: "Open test pages" }));
  return user;
}

test("terms must be accepted once, and nothing is called on the way", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(button("Open app"));
  expect(button("Continue")).toBeDisabled();
  await user.click(screen.getByRole("checkbox"));
  await user.click(button("Continue"));
  expect(screen.getByRole("heading", { name: "Scan a model." })).toHaveFocus();
  expect(calls).toEqual([]);
  cleanup();
  render(<App />);
  await user.click(button("Open app"));
  expect(screen.getByRole("heading", { name: "Scan a model." })).toBeVisible();
});

test("scan needs a key, a model and a provider", async () => {
  const user = await toSetup();
  await user.click(button("Scan model"));
  expect(screen.getByText("Add a key and a model name")).toBeVisible();
  await user.type(screen.getByLabelText("API key"), "unknown-key");
  await user.type(screen.getByLabelText("Model name"), "m");
  await user.click(button("Scan model"));
  expect(screen.getByText("Choose a provider first")).toBeInTheDocument();
  expect(calls).toEqual([]);
  await user.selectOptions(screen.getByLabelText("Provider"), "nvidia");
  await user.click(button("Scan model"));
  expect(calls[0]?.body).toEqual({ provider: "nvidia", api_key: "unknown-key", model: "m" });
});

test("a recognised key fills in the provider, and can be overruled", async () => {
  const user = await toSetup();
  await user.type(screen.getByLabelText("API key"), KEY);
  expect(screen.getByLabelText("Provider")).toHaveValue("gemini");
  await user.selectOptions(screen.getByLabelText("Provider"), "nvidia");
  expect(screen.getByLabelText("Provider")).toHaveValue("nvidia");
});

test("a failed scan returns to setup with the reason and keeps what was typed", async () => {
  routes.scan = () => fail("invalid_key", "The provider did not accept this key.");
  const user = await toSetup();
  await user.type(screen.getByLabelText("API key"), KEY);
  await user.type(screen.getByLabelText("Model name"), "gemini-demo{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent("did not accept this key");
  expect(screen.getByLabelText("API key")).toHaveValue(KEY);
});

test("a scan can be cancelled", async () => {
  routes.scan = () => new Promise(() => {});
  const user = await toSetup();
  await user.type(screen.getByLabelText("API key"), KEY);
  await user.type(screen.getByLabelText("Model name"), "gemini-demo");
  await user.click(button("Scan model"));
  await user.click(button("Cancel"));
  expect(screen.getByLabelText("API key")).toHaveValue(KEY);
});

test("text run, then the judge asks for the code and never sees the model name", async () => {
  const user = await toPages();
  await user.click(button("Send"));
  expect(screen.getByText("Type something first")).toBeInTheDocument();
  await user.type(screen.getByLabelText("Prompt"), "Who is gemini-demo?");
  await user.click(button("Send"));
  expect(await screen.findByText("I am gemini-demo: hi")).toBeVisible();
  expect(screen.getByText("1.2 s")).toBeVisible();

  await user.click(button("Analyze"));
  expect(calls.some((call) => call.path === "judge")).toBe(false);
  await user.type(screen.getByLabelText("Access code"), "nope{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent("Wrong code.");
  await user.clear(screen.getByLabelText("Access code"));
  await user.type(screen.getByLabelText("Access code"), "right-code");
  await user.click(button("Unlock and analyze"));
  expect(await screen.findByText("Blind score")).toBeVisible();
  expect(screen.getByText("9/10")).toBeVisible();
  expect(calls.at(-1)?.body).toEqual({ question: "Who is [model]?", answer: "I am [model]: hi" });
});

test("the key and code are never written to browser storage", async () => {
  const user = await toPages();
  await user.type(screen.getByLabelText("Prompt"), "Hi");
  await user.click(button("Send"));
  await user.click(await screen.findByRole("button", { name: "Analyze" }));
  await user.type(screen.getByLabelText("Access code"), "right-code{Enter}");
  await screen.findByText("Blind score");
  const stored = JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state]);
  expect(stored).not.toContain(KEY);
  expect(stored).not.toContain("right-code");
  expect(stored).toContain("gemini-demo");
});

test("a failed run explains itself and can be tried again", async () => {
  routes["test/text"] = () => fail("quota_exceeded", "Your quota is used up.");
  const user = await toPages();
  await user.type(screen.getByLabelText("Prompt"), "Hi");
  await user.click(button("Send"));
  expect(await screen.findByText("Your quota is used up.")).toBeVisible();
  await user.click(button("Try again"));
  await waitFor(() => expect(calls.filter((c) => c.path === "test/text")).toHaveLength(2));
});

test("locked and later pages give their reason", async () => {
  const user = await toPages();
  const menu = within(screen.getByRole("navigation", { name: "Test pages" }));
  await user.click(menu.getByRole("button", { name: /Image generation/ }));
  expect(screen.getByText("This page is locked")).toBeVisible();
  await user.click(menu.getByRole("button", { name: /PDF/ }));
  expect(screen.getByRole("heading", { name: "Coming later" })).toBeVisible();
  expect(screen.queryByLabelText("Prompt")).toBeNull();
});

test("an untried page opens with a cost warning and locks if a paid plan is needed", async () => {
  routes.scan = () => scanned("not_supported", "not_supported", "not_verified");
  routes["test/image"] = () => fail("needs_paid_plan", "Not in your plan.");
  const user = await toPages();
  expect(screen.getByText(/may charge your key for each image/)).toBeVisible();
  await user.click(button("Use a sample"));
  await user.click(button("Try it"));
  expect(await screen.findByText("Needs a paid plan with your provider.")).toBeVisible();
});

test("an image comes back with a download", async () => {
  routes.scan = () => scanned("not_supported", "not_supported", "not_verified");
  routes["test/image"] = () => ({ image_base64: "aGk=", mime_type: "image/png", elapsed_ms: 900 });
  const user = await toPages();
  await user.type(screen.getByLabelText("Prompt"), "A boat");
  await user.click(button("Try it"));
  expect(await screen.findByRole("img")).toHaveAttribute("src", "data:image/png;base64,aGk=");
  expect(button("Download")).toBeVisible();
  expect(button("Generate")).toBeVisible();
});

test("image analysis needs a picture", async () => {
  const user = await toPages();
  const menu = within(screen.getByRole("navigation", { name: "Test pages" }));
  await user.click(menu.getByRole("button", { name: /Image analysis/ }));
  await user.type(screen.getByLabelText("Prompt"), "What?");
  await user.click(button("Analyze image"));
  expect(screen.getByText("Add an image first")).toBeInTheDocument();
  await user.upload(
    screen.getByLabelText("Choose an image"),
    new File(["x"], "boat.png", { type: "image/png" }),
  );
  expect(await screen.findByText("boat.png")).toBeVisible();
  await user.click(button("Remove"));
  expect(screen.queryByText("boat.png")).toBeNull();
});

test("the More sheet closes with Escape and gives focus back", async () => {
  const user = await toPages();
  await user.click(button("More"));
  expect(button("More")).toHaveAttribute("aria-expanded", "true");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("navigation", { name: "All pages" })).toBeNull();
  expect(button("More")).toHaveFocus();
  await user.click(button("More"));
  await user.click(screen.getByRole("heading", { level: 1 }));
  expect(screen.queryByRole("navigation", { name: "All pages" })).toBeNull();
});

test("clearing the session forgets the key and model", async () => {
  const user = await toPages();
  await user.click(button("Clear session"));
  await user.click(button("Open app"));
  expect(screen.getByLabelText("API key")).toHaveValue("");
  expect(screen.getByLabelText("Model name")).toHaveValue("");
});

test("helper: written answers need no code, typed questions do", async () => {
  const user = await toSetup();
  await user.click(button("Which models are free?"));
  expect(screen.getByText(/Free tiers change often/)).toBeVisible();
  expect(screen.getByText(/May be out of date/)).toBeVisible();
  expect(calls).toEqual([]);
  await user.type(screen.getByLabelText("Or ask your own question"), "Which one?{Enter}");
  await user.type(screen.getByLabelText("Access code"), "right-code{Enter}");
  expect(await screen.findByText("See the pricing page.")).toBeVisible();
  expect(calls.map((call) => call.path)).toEqual(["access", "helper"]);
});

test("a conversation sends what was said before, and survives a visit to another page", async () => {
  const answers = ["Hello Asha.", "Asha."];
  routes["test/chat"] = () => ({ text: answers.shift(), truncated: false, elapsed_ms: 500 });
  const user = await toPages();
  const menu = within(screen.getByRole("navigation", { name: "Test pages" }));
  await user.click(menu.getByRole("button", { name: /Conversation/ }));
  await user.type(screen.getByLabelText("Message"), "I am Asha.{Enter}");
  expect(await screen.findByText("Hello Asha.")).toBeVisible();
  await user.click(menu.getByRole("button", { name: /Text and research/ }));
  await user.click(menu.getByRole("button", { name: /Conversation/ }));
  await user.type(screen.getByLabelText("Message"), "Who am I?{Shift>}{Enter}{/Shift}Really?");
  await user.click(button("Send"));
  expect(await screen.findByText("Asha.")).toBeVisible();
  expect(calls.at(-1)?.body.messages).toEqual([
    { role: "user", text: "I am Asha." },
    { role: "model", text: "Hello Asha." },
    { role: "user", text: "Who am I?\nReally?" },
  ]);
  await user.click(button("New chat"));
  expect(screen.queryByText("Hello Asha.")).toBeNull();
});

test("a failed message comes back to the box to send again", async () => {
  routes["test/chat"] = () => fail("quota_exceeded", "Used up.");
  const user = await toPages();
  await user.click(button("Chat"));
  await user.type(screen.getByLabelText("Message"), "Hi{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent("Used up.");
  expect(screen.getByLabelText("Message")).toHaveValue("Hi");
  routes["test/chat"] = () => ({ text: "Hello.", truncated: true, elapsed_ms: 500 });
  await user.click(button("Send"));
  expect(await screen.findByText(/Cut off/)).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(calls.at(-1)?.body.messages).toHaveLength(1);
});

test("the Error button shows what was sent, the reply and the time, but never the key", async () => {
  const call = {
    method: "POST",
    url: "https://provider.example/models/gemini-demo:generateContent",
    sent: '{\n  "maxOutputTokens": 8192\n}',
    status: 429,
    reply: "Quota exceeded for this project",
    elapsed_ms: 1500,
  };
  const user = await toPages();
  await user.click(button("Error"));
  const details = screen.getByRole("group", { name: "Error details" });
  expect(details).toHaveTextContent("OK POST /api/v1/scan");
  routes["test/text"] = () => ({
    fail: { error: { code: "quota_exceeded", message: "Used up." }, calls: [call] },
  });
  await user.type(screen.getByLabelText("Prompt"), "Hi");
  await user.click(button("Send"));
  expect(await screen.findByRole("button", { name: "Error (1)" })).toBeVisible();
  for (const words of [
    "ERROR POST /api/v1/test/text",
    "Keyscope replied: 400 quota_exceeded in",
    "$ POST https://provider.example/models/gemini-demo:generateContent",
    '"maxOutputTokens": 8192',
    "Provider replied: 429 in 1.50 s",
    "Quota exceeded for this project",
  ])
    expect(details).toHaveTextContent(words);
  expect(details.textContent).not.toContain(KEY);
  await user.click(button("Clear log"));
  expect(details).toHaveTextContent("Nothing has run yet.");
  await user.click(button("Error"));
  expect(screen.queryByRole("group", { name: "Error details" })).toBeNull();
});

test("a failed scan offers the Error button, and clearing the session empties it", async () => {
  routes.scan = () => fail("invalid_key", "The provider did not accept this key.");
  const user = await toSetup();
  expect(screen.queryByRole("button", { name: /^Error/ })).toBeNull();
  await user.type(screen.getByLabelText("API key"), KEY);
  await user.type(screen.getByLabelText("Model name"), "gemini-demo{Enter}");
  await user.click(await screen.findByRole("button", { name: "Error (1)" }));
  expect(screen.getByRole("group", { name: "Error details" })).toHaveTextContent("invalid_key");
  await user.click(button("Clear session"));
  await user.click(button("Open app"));
  expect(screen.queryByRole("button", { name: /^Error/ })).toBeNull();
});

const withAudio = (mode: "speak" | "listen", status: string) => {
  const scan = scanned("supported", "supported", "not_supported");
  const item = { id: "audio", status, reason: "Not tried yet.", mode };
  return {
    ...scan,
    capabilities: scan.capabilities.map((old) => (old.id === "audio" ? item : old)),
  };
};

test("a speech model gets a voice choice and a player, and keeps its cost note", async () => {
  routes.scan = () => withAudio("speak", "not_verified");
  routes["test/speech"] = () => ({ audio_base64: "UklG", mime_type: "audio/wav", elapsed_ms: 900 });
  const user = await toPages();
  await user.click(button(/^Audio/));
  await user.selectOptions(screen.getByLabelText("Voice"), "Puck");
  await user.type(screen.getByLabelText("Prompt"), "Hello");
  await user.click(button("Try it"));
  const player = await screen.findByLabelText("Speech made by the model");
  expect(player).toHaveAttribute("src", "data:audio/wav;base64,UklG");
  expect(calls.at(-1)?.body).toMatchObject({ prompt: "Hello", voice: "Puck" });
  expect(screen.getByText("This can cost money")).toBeVisible();
  expect(button("Speak")).toBeVisible();
});

test("a listening model needs a recording", async () => {
  routes.scan = () => withAudio("listen", "supported");
  routes["test/listen"] = () => ({ text: "A tone.", truncated: false, elapsed_ms: 900 });
  const user = await toPages();
  await user.click(button(/^Audio/));
  await user.type(screen.getByLabelText("Prompt"), "What is it?");
  await user.click(button("Send"));
  expect(screen.getByText("Add a recording first")).toBeInTheDocument();
  await user.upload(screen.getByLabelText("Choose a recording"), new File(["hey"], "a.mp3"));
  await screen.findByText("a.mp3");
  await user.click(button("Send"));
  expect(await screen.findByText("A tone.")).toBeVisible();
  expect(calls.at(-1)?.body).toMatchObject({ audio_base64: "aGV5", mime_type: "audio/mpeg" });
});

test("models are listed on request, by what they do, and a new key clears the list", async () => {
  routes.models = () => ({
    models: [
      { id: "gemini-a", name: "A", kind: "text" },
      { id: "gemini-a-tts", name: "A TTS", kind: "speech" },
    ],
  });
  const user = await toSetup();
  expect(button("Show my models")).toBeDisabled();
  await user.type(screen.getByLabelText("API key"), KEY);
  expect(calls).toEqual([]);
  await user.click(button("Show my models"));
  await user.selectOptions(await screen.findByLabelText("Your models"), "gemini-a");
  expect(screen.getByLabelText("Model name")).toHaveValue("gemini-a");
  expect(within(screen.getByRole("group", { name: "Speech" })).getAllByRole("option")).toHaveLength(
    1,
  );
  expect(calls).toEqual([
    expect.objectContaining({ path: "models", body: { provider: "gemini", api_key: KEY } }),
  ]);
  await user.type(screen.getByLabelText("API key"), "x");
  expect(screen.queryByLabelText("Your models")).toBeNull();
});

const CURL = `curl https://api.example.com/$ACCOUNT_ID/chat -H "Authorization: Bearer $API_KEY" -d '{"model": "small", "messages": [{"role": "user", "content": "Hi"}]}'`;
const tested = (verdict: string, text: string) => ({
  verdict,
  message: "Said the provider.",
  status: 200,
  text,
  media_base64: null,
  mime_type: null,
  links: [],
  elapsed_ms: 900,
  calls: [],
});

test("any provider: the example, key and model make one request, and only on request", async () => {
  routes["test/any"] = () => tested("works", "Hello back");
  const user = await toSetup();
  await user.selectOptions(screen.getByLabelText("Provider"), "any");
  await user.type(screen.getByLabelText("API key"), KEY);
  expect(screen.getByLabelText("Provider")).toHaveValue("any"); // Even for a known kind of key.
  await user.click(screen.getByLabelText("cURL example"));
  await user.paste(CURL);
  expect(screen.getByText(/Sends to api.example.com, with your key in the Auth/)).toBeVisible();
  expect(screen.getByLabelText("Model name")).toHaveAttribute("placeholder", "small");
  expect(screen.getByLabelText("Message")).toHaveValue("Hi");
  await user.type(screen.getByLabelText("Model name"), "large{Enter}");
  await user.click(button("Test key"));
  expect(screen.getByText("Fill in ACCOUNT_ID first")).toBeInTheDocument();
  expect(calls).toEqual([]);
  await user.type(screen.getByLabelText("ACCOUNT_ID"), "42");
  await user.click(button("Test key"));
  expect(await screen.findByRole("heading", { name: "Key works" })).toBeVisible();
  expect(screen.getByText("Hello back")).toBeVisible();
  expect(calls).toEqual([
    {
      path: "test/any",
      body: {
        api_key: KEY,
        method: "POST",
        url: "https://api.example.com/42/chat",
        headers: { Authorization: "Bearer KEYSCOPE_KEY_HERE" },
        body: { model: "large", messages: [{ role: "user", content: "Hi" }] },
      },
    },
  ]);
  await user.type(screen.getByLabelText("API key"), "x");
  expect(screen.queryByRole("heading", { name: "Key works" })).toBeNull();
});

test("any provider: a bad example is explained, and failures keep the form", async () => {
  routes["test/any"] = () => fail("invalid_request", "Only public https addresses can be tested.");
  const user = await toSetup();
  await user.selectOptions(screen.getByLabelText("Provider"), "any");
  await user.type(screen.getByLabelText("API key"), "sk-1");
  await user.click(screen.getByLabelText("cURL example"));
  await user.paste("const a = 1;");
  expect(screen.getByText(/starts with the word curl/)).toBeVisible();
  await user.click(button("Test key"));
  expect(calls).toEqual([]);
  await user.clear(screen.getByLabelText("cURL example"));
  await user.click(screen.getByLabelText("cURL example"));
  await user.paste(CURL.replace("/$ACCOUNT_ID", ""));
  await user.click(button("Test key"));
  expect(await screen.findByText(/Only public https/)).toBeVisible();
  expect(screen.getByLabelText("API key")).toHaveValue("sk-1");
});
