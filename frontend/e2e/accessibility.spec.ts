import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./app";

async function check(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  const found = violations.map((rule) => `${rule.id}: ${rule.nodes.map((node) => node.target)}`);
  expect.soft(found, screen).toEqual([]);
}

test("every screen passes the automatic accessibility rules", async ({ app }) => {
  const { page } = app;
  await page.goto("/");
  await check(page, "landing");
  await app.button("Open app").click();
  await check(page, "terms");
  await page.getByRole("checkbox").check();
  await app.button("Continue").click();
  await check(page, "setup");
  await page.getByLabel("API key").fill("AIza-good");
  await app.button("Show my models").click();
  await expect(page.getByLabel("Your models")).toBeVisible();
  await check(page, "model list");
  await app.scan(`gemini-demo-${app.tag}`, "AIza-bad");
  await expect(page.getByText("The provider did not accept this key.")).toBeVisible();
  await check(page, "scan failed");
  await app.scan(`gemini-slow-${app.tag}`);
  await expect(app.button("Cancel")).toBeVisible();
  await check(page, "scanning");
  await expect(app.button("Open test pages")).toBeVisible({ timeout: 18_000 });
  await check(page, "results");
});

test("every test page passes the automatic accessibility rules", async ({ app }) => {
  const { page } = app;
  await app.openPages(`gemini-demo-${app.tag}`);
  await check(page, "text, empty");
  await app.run("long");
  await expect(page.getByRole("group", { name: "Answer" })).toBeVisible();
  await check(page, "text, long answer");
  await app.button("Error").click();
  await check(page, "error details");
  await app.button("Analyze").click();
  await expect(page.getByLabel("Access code")).toBeVisible();
  await check(page, "access code");
  await app.menu(/Conversation/);
  await check(page, "conversation, empty");
  await page.getByLabel("Message", { exact: true }).fill("Hello");
  await app.button("Send").click();
  await expect(page.getByText(/A rate limit is/)).toBeVisible();
  await check(page, "conversation");
  await app.menu(/Image analysis/);
  await check(page, "image analysis");
  await app.menu(/Image generation/);
  await check(page, "locked");
  await app.menu(/Audio/);
  await check(page, "audio, recording");
  await app.menu(/PDF/);
  await check(page, "coming later");
});

test("the speech page passes the automatic accessibility rules", async ({ app }) => {
  await app.openPages(`gemini-tts-${app.tag}`);
  await app.run("Welcome", "Try it");
  await expect(app.page.getByLabel("Speech made by the model")).toBeVisible();
  await check(app.page, "speech");
});
