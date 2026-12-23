import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import { CODE, GOOD_KEY, expect, test } from "./app";

const PICTURE = "../design/screenshots/mobile/04-login.png";

test("scan, test text and get a blind score", async ({ app }) => {
  const { page } = app;
  const model = `gemini-demo-${app.tag}`;
  await app.start();
  expect(await app.calls()).toEqual([]);
  await app.scan(model);
  await expect(page.getByText("Result for Gemini Demo")).toBeVisible();
  const scanCalls = await app.calls();
  expect(scanCalls).toHaveLength(4);
  expect(JSON.stringify(scanCalls)).not.toContain("responseModalities");

  await app.button("Open test pages").click();
  await app.run(`Question ${app.tag} for ${model}`);
  await expect(page.getByRole("group", { name: "Answer" })).toContainText("A rate limit is");
  await expect(page.getByText(/^\d+\.\d s$/)).toBeVisible();

  await app.button("Analyze").click();
  await page.getByLabel("Access code").fill("wrong-code");
  await app.button("Unlock and analyze").click();
  await expect(page.getByText("That access code is not right.")).toBeVisible();
  await page.getByLabel("Access code").fill(CODE);
  await app.button("Unlock and analyze").click();
  await expect(page.getByText("Blind score")).toBeVisible();
  await expect(page.getByText("9/10")).toBeVisible();

  const judged = (await app.calls()).filter((call) => call.path.includes("/nvidia/chat"));
  expect(judged).toHaveLength(1);
  const sent = JSON.stringify(judged[0]?.body.messages);
  expect(sent).toContain("[model]");
  expect(sent).not.toContain(model);
});

test("image analysis by upload and by drag and drop", async ({ app }) => {
  const { page } = app;
  await app.openPages(`gemini-demo-${app.tag}`);
  await app.menu(/Image analysis/);
  await page.getByLabel("Choose an image").setInputFiles(PICTURE);
  await expect(page.getByText("04-login.png")).toBeVisible();
  await app.run("What is this?", "Analyze image");
  await expect(page.getByText("A paper boat floating on calm water.")).toBeVisible();

  await app.button("Remove").click();
  const drop = async (name: string, type: string) => {
    const data = await page.evaluateHandle(
      ([fileName, fileType]) => {
        const transfer = new DataTransfer();
        transfer.items.add(new File(["x"], fileName!, { type: fileType }));
        return transfer;
      },
      [name, type],
    );
    await page.locator(".pick").dispatchEvent("drop", { dataTransfer: data });
  };
  await drop("notes.txt", "text/plain");
  await expect(page.getByText("Use a PNG, JPG or WEBP image")).toBeVisible();
  await drop("fake.png", "image/png");
  await expect(page.getByText("fake.png")).toBeVisible();
  await app.button("Analyze image").click();
  await expect(page.getByText("Use a PNG, JPG or WEBP image.")).toBeVisible();
});

test("an image model is never run by a scan, then makes a picture to download", async ({ app }) => {
  const { page } = app;
  await app.start();
  await app.scan(`gemini-image-${app.tag}`);
  await expect(page.getByText("Not yet verified", { exact: true })).toBeVisible();
  expect((await app.calls()).map((call) => call.path.includes("generate"))).toEqual([false]);
  await app.button("Open test pages").click();
  await expect(page.getByText(/may charge your key for each image/)).toBeVisible();
  await app.run("A paper boat", "Try it");
  await expect(page.getByAltText(/Image made by the model/)).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent("download"), app.button("Download").click()]);
  expect(file.suggestedFilename()).toBe("keyscope-image.png");
  expect((await readFile(await file.path())).subarray(1, 4).toString()).toBe("PNG");
  await expect(app.button("Generate")).toBeVisible();
});

test("a paid-plan refusal locks the page with the reason", async ({ app }) => {
  await app.openPages(`gemini-paid-image-${app.tag}`);
  await app.run("A paper boat", "Try it");
  await expect(app.page.getByText("Needs a paid plan with your provider.")).toBeVisible();
  await expect(app.page.getByLabel("Prompt")).toHaveCount(0);
});

test("NVIDIA text and image models", async ({ app }) => {
  const { page } = app;
  await app.openPages(`nvidia/textonly-${app.tag}`, "nvapi-visitor");
  await app.run("Hello");
  await expect(page.getByText("Hello from the NVIDIA stand-in.")).toBeVisible();
  await app.menu(/Image analysis/);
  await expect(page.getByText("Not supported by this model.")).toBeVisible();
  await app.button("Try another model").click();
  await app.scan(`maker/flux-${app.tag}`, "nvapi-visitor");
  await app.button("Open test pages").click();
  await app.run("A paper boat", "Try it");
  await expect(page.getByAltText(/Image made by the model/)).toBeVisible();
});

test("failed scans say what to fix, and the next try works", async ({ app }) => {
  const { page } = app;
  await app.start();
  await app.scan(`gemini-demo-${app.tag}`, "AIza-bad");
  await expect(page.getByText("The provider did not accept this key.")).toBeVisible();
  await app.scan(`gemini-missing-${app.tag}`);
  await expect(page.getByText("The provider does not know this model.")).toBeVisible();
  await app.scan(`gemini-demo-${app.tag}`);
  await expect(app.button("Open test pages")).toBeVisible();
});

test("a used-up quota is explained and tried again only on request", async ({ app }) => {
  await app.openPages(`gemini-demo-${app.tag}`);
  await app.run(`quota ${app.tag}`);
  await expect(app.page.getByText("Your quota with the provider is used up.")).toBeVisible();
  const before = (await app.calls()).length;
  await app.button("Try again").click();
  await expect(app.page.getByText("Your quota with the provider is used up.")).toBeVisible();
  await expect.poll(async () => (await app.calls()).length).toBe(before + 1);
});

test("the Error button shows the provider's own words and hides the key", async ({ app }) => {
  const { page } = app;
  await app.openPages(`gemini-demo-${app.tag}`);
  await app.run(`quota ${GOOD_KEY}`);
  await app.button("Error (1)").click();
  const details = page.getByRole("group", { name: "Error details" });
  await expect(details).toContainText("Provider replied: 429");
  await expect(details).toContainText("limit: 20");
  await expect(details).toContainText("quota [key hidden]");
  await expect(details).toContainText("Step 4 of 4");
  await expect(details).not.toContainText(GOOD_KEY);
});

test("a conversation carries on from what was said", async ({ app }) => {
  const { page } = app;
  await app.openPages(`gemini-demo-${app.tag}`);
  await app.menu(/Conversation/);
  const before = (await app.calls()).length;
  for (const words of ["Hello", "And then?"]) {
    await page.getByLabel("Message", { exact: true }).fill(words);
    await page.getByLabel("Message", { exact: true }).press("Enter");
    await expect(page.getByText("Thinking")).toHaveCount(0);
    await expect(app.button("Send")).toBeEnabled();
  }
  await expect(page.getByRole("log")).toContainText("And then?");
  const sent = (await app.calls()).slice(before).map((call) => call.body.contents as unknown[]);
  expect(sent.map((contents) => contents.length)).toEqual([1, 3]);
});

test("a speech model speaks typed text, and the scan makes none", async ({ app }) => {
  const { page } = app;
  await app.start();
  await app.scan(`gemini-3.8-flash-tts-${app.tag}`);
  await app.button("Open test pages").click();
  await expect(page.getByRole("heading", { name: "Audio" })).toBeVisible();
  expect(await app.calls()).toHaveLength(1);
  await page.getByLabel("Voice").selectOption("Puck");
  await app.run("Welcome to Keyscope.", "Try it");
  const player = page.getByLabel("Speech made by the model");
  await expect
    .poll(() => player.evaluate((audio: HTMLAudioElement) => audio.duration))
    .toBeCloseTo(1, 1);
  await player.evaluate((audio: HTMLAudioElement) => audio.play());
  const saved = page.waitForEvent("download");
  await app.button("Download").click();
  expect((await saved).suggestedFilename()).toBe("keyscope-speech.wav");
  await app.menu(/Conversation/);
  await expect(page.getByText("This model makes audio, not text.")).toBeVisible();
});

test("a recording can be asked about", async ({ app }) => {
  const { page } = app;
  await app.openPages(`gemini-demo-${app.tag}`);
  await app.menu(/Audio/);
  const wav = Buffer.concat([Buffer.from("RIFF\0\0\0\0WAVE"), Buffer.alloc(64)]);
  await page
    .getByLabel("Choose a recording")
    .setInputFiles({ name: "Note.WAV", mimeType: "audio/x-wav", buffer: wav });
  await app.button("Use a sample").click();
  await app.button("Send").click();
  await expect(page.getByText("The recording is a steady tone.")).toBeVisible();
});

test("a model is chosen from the key's own list", async ({ app }) => {
  const { page } = app;
  await app.start();
  await expect(app.button("Show my models")).toBeDisabled();
  await page.getByLabel("API key").fill("AIza-bad");
  await app.button("Show my models").click();
  await expect(page.getByText("The provider did not accept this key.")).toBeVisible();
  await page.getByLabel("API key").fill(GOOD_KEY);
  await app.button("Show my models").click();
  await expect(page.locator("optgroup[label='Speech'] option")).toHaveText("gemini-demo-tts");
  await page.getByLabel("Your models").selectOption("gemini-demo");
  await expect(page.getByLabel("Model name")).toHaveValue("gemini-demo");
  await app.button("Scan model").click();
  await expect(app.button("Open test pages")).toBeVisible();
});

test("any provider: a cURL example tests a key, and private addresses are refused", async ({
  app,
}) => {
  const { page } = app;
  const curl = (host: string) =>
    `curl https://${host}/v1/chat -H "Authorization: Bearer $KEY" -d '{"model":"m","prompt":"Hi"}'`;
  await app.start();
  await page.getByLabel("Provider").selectOption("any");
  await page.getByLabel("API key").fill("sk-anything");
  await page.getByLabel("cURL example").fill(curl("localhost"));
  await app.button("Test key").click(); // The real server answers this one.
  await expect(page.getByText("Only public https addresses can be tested.")).toBeVisible();
  // The server reaches only public sites, so a provider's reply is made up here.
  await page.route("**/api/v1/test/any", (route) =>
    route.fulfill({
      json: {
        verdict: "works",
        message: "The provider accepted this key and answered.",
        status: 200,
        text: "Hello from anywhere.",
        media_base64: null,
        mime_type: null,
        links: ["https://files.example.com/a.png"],
        elapsed_ms: 800,
        calls: [
          { method: "POST", url: "https://a", sent: "", status: 200, reply: "{}", elapsed_ms: 800 },
        ],
      },
    }),
  );
  await page.getByLabel("cURL example").fill(curl("api.example.com"));
  await app.button("Test key").click();
  await expect(page.getByRole("heading", { name: "Key works" })).toBeVisible();
  await expect(page.getByText("Hello from anywhere.")).toBeVisible();
  await page.getByText("The provider's own reply").click();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((rule) => rule.id)).toEqual([]);
});

test("a slow scan can be cancelled", async ({ app }) => {
  await app.start();
  await app.scan(`gemini-slow-${app.tag}`);
  await app.button("Cancel").click();
  await expect(app.page.getByLabel("API key")).toHaveValue(GOOD_KEY);
  await app.page.waitForTimeout(5000); // Longer than the slow reply.
  await expect(app.button("Open test pages")).toHaveCount(0);
});

test("a slow answer can be cancelled, and leaving the page drops it", async ({ app }) => {
  const { page } = app;
  await app.openPages(`gemini-demo-${app.tag}`);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/v1/test/text", async (route) => {
    await held;
    await route.continue().catch(() => {});
  });
  await app.run("Hello");
  await app.button("Cancel").click();
  await expect(page.getByText("Your result will show here.")).toBeVisible();
  await app.button("Send").click();
  await app.menu(/Image analysis/);
  release();
  await expect(page.getByRole("heading", { name: "Image analysis" })).toBeVisible();
  await expect(page.getByText("Your result will show here.")).toBeVisible();
});

test("Back and Forward keep the session, a refresh clears the key", async ({ app }) => {
  const { page } = app;
  await app.openPages(`gemini-demo-${app.tag}`);
  await app.menu(/PDF/);
  await expect(page.getByRole("heading", { name: "Coming later" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Text and research" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Scan results" })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel("API key")).toHaveValue(GOOD_KEY);
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Scan results" })).toBeVisible();

  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state, document.cookie]),
  );
  expect(stored).not.toContain(GOOD_KEY);
  await page.reload();
  await app.button("Open app").click();
  await expect(page.getByLabel("API key")).toHaveValue("");
  await expect(page.getByLabel("Model name")).toHaveValue(`gemini-demo-${app.tag}`);
});

test("the helper answers a typed question after the code", async ({ app }) => {
  const { page } = app;
  await app.start();
  await page.getByLabel("Or ask your own question").fill(`Which are free? ${app.tag}`);
  await app.button("Ask").click();
  await page.getByLabel("Access code").fill(CODE);
  await app.button("Unlock and ask").click();
  await expect(page.getByText("Check the provider's pricing page.")).toBeVisible();
  await expect(page.getByText(/May be out of date/)).toBeVisible();
});

test("a sleeping server is woken with /health, and the scan is sent once", async ({ app }) => {
  const { page } = app;
  await page.clock.install();
  await app.start();
  let health = 0;
  let scans = 0;
  await page.route("**/health", (route) =>
    ++health < 3 ? route.fulfill({ status: 503 }) : route.continue(),
  );
  page.on("request", (request) => request.url().endsWith("/scan") && scans++);
  await page.clock.fastForward("11:00");
  await app.scan(`gemini-demo-${app.tag}`);
  await expect.poll(() => health).toBe(1);
  await page.clock.runFor(1600);
  await expect(page.getByText(/The server is waking up/)).toBeVisible();
  await page.clock.runFor(3000);
  await expect(app.button("Open test pages")).toBeVisible();
  await expect(page.getByText(/The server is waking up/)).toHaveCount(0);
  expect([health, scans]).toEqual([3, 1]);
});

test("the whole flow works with the keyboard alone", async ({ app }) => {
  const { page } = app;
  await page.goto("/");
  const press = async (name: string) => {
    await app.button(name).focus();
    await page.keyboard.press("Enter");
  };
  await press("Open app");
  await page.getByRole("checkbox").focus();
  await page.keyboard.press("Space");
  await press("Continue");
  await expect(page.getByRole("heading", { name: "Scan a model." })).toBeFocused();
  await page.getByLabel("API key").focus();
  await page.keyboard.type(GOOD_KEY);
  await page.getByLabel("Model name").focus();
  await page.keyboard.type(`gemini-demo-${app.tag}`);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Scan results" })).toBeFocused();
  await press("Open test pages");
  await expect(page.getByRole("heading", { name: "Text and research" })).toBeFocused();
});
