import { randomUUID } from "node:crypto";
import { test as base, expect, type Page } from "@playwright/test";

export const CODE = "friends-only-code";
export const GOOD_KEY = "AIza-visitor-key";

interface Call {
  path: string;
  body: Record<string, unknown>;
}

export class Keyscope {
  /** Makes this test's calls easy to find among those of other tests. */
  readonly tag = randomUUID().slice(0, 8);

  constructor(
    readonly page: Page,
    private readonly mobile: boolean,
  ) {}

  button = (name: string) => this.page.getByRole("button", { name, exact: true });

  async start() {
    await this.page.goto("/");
    await this.button("Open app").click();
    await this.page.getByRole("checkbox").check();
    await this.button("Continue").click();
  }

  async scan(model: string, key = GOOD_KEY) {
    await this.page.getByLabel("API key").fill(key);
    await this.page.getByLabel("Model name").fill(model);
    await this.button("Scan model").click();
  }

  async openPages(model: string, key = GOOD_KEY) {
    await this.start();
    await this.scan(model, key);
    await this.button("Open test pages").click();
  }

  async menu(name: RegExp) {
    if (this.mobile) await this.button("More").click();
    await this.page
      .getByRole("navigation", { name: this.mobile ? "All pages" : "Test pages" })
      .getByRole("button", { name })
      .click();
  }

  async run(prompt: string, action = "Send") {
    await this.page.getByLabel("Prompt").fill(prompt);
    await this.button(action).click();
  }

  /** What the pretend providers received for this test. */
  async calls(text = this.tag): Promise<Call[]> {
    const reply = await fetch("http://127.0.0.1:9009/calls");
    const calls = (await reply.json()) as Call[];
    return calls.filter((call) => JSON.stringify(call).includes(text));
  }
}

/** Every test also fails on script errors, blocked content, outside requests or sideways scroll. */
export const test = base.extend<{ app: Keyscope }>({
  app: async ({ browser, baseURL, viewport, hasTouch }, provide, info) => {
    const context = await browser.newContext({
      viewport,
      hasTouch,
      reducedMotion: "reduce",
      extraHTTPHeaders: { "x-visitor": randomUUID() }, // Keeps rate limits separate.
    });
    const page = await context.newPage();
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && !message.text().startsWith("Failed to load resource"))
        problems.push(message.text());
    });
    page.on("request", (request) => {
      if (!request.url().startsWith(String(baseURL)) && !request.url().startsWith("data:"))
        problems.push(`outside request: ${new URL(request.url()).origin}`);
    });
    await provide(new Keyscope(page, info.project.name === "mobile"));
    const extra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(extra, "sideways scroll").toBeLessThanOrEqual(0);
    expect(problems).toEqual([]);
    await context.close();
  },
});
export { expect };
