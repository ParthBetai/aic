import crypto from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Browser, type BrowserContextOptions, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";
import { readLocalInbox } from "@/lib/email";
import { testDbUrls } from "../support/test-db";

export async function ownerQuery<T extends object>(sql: string, params: unknown[] = []): Promise<T[]> {
  const client = new Client({ connectionString: testDbUrls("aic_test_e2e").owner });
  await client.connect();
  try {
    return (await client.query<T>(sql, params)).rows;
  } finally {
    await client.end();
  }
}

/** The newest email to this person, or the newest one that mentions something when other tests write to them too. */
export function latestEmailText(recipient: string, mentioning = ""): string {
  const email = readLocalInbox().find(
    (m) => m.to.toLowerCase() === recipient.toLowerCase() && m.text.includes(mentioning)
  );
  if (!email) throw new Error(`No email found in local inbox for ${recipient}`);
  return email.text;
}

export async function checkPage(page: Page, label: string, shotPath?: string): Promise<void> {
  const width = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    window: window.innerWidth,
  }));
  expect(width.content, `sideways scroll on ${label}`).toBeLessThanOrEqual(width.window);
  // A colour measured halfway through a hover is not a colour anyone reads.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((animation) => animation.finished)));
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.html} ${n.failureSummary ?? ""}`).join(", ")}`),
    `accessibility on ${label}`
  ).toEqual([]);
  if (shotPath) await saveShot(page, shotPath);
}

/** Pictures are evidence for a gate. An ordinary run leaves the saved ones alone. */
export async function saveShot(page: Page, path: string): Promise<void> {
  if (process.env.SAVE_SHOTS) await page.screenshot({ path, fullPage: true });
}

/** Reaches a control the way a keyboard user does, so an unreachable control fails the test. */
export async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  await expect(target).toBeEnabled();
  for (let i = 0; i < 80; i += 1) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${target}`);
}

export async function typeInto(page: Page, target: Locator, text: string): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.type(text);
}

export async function pressOn(page: Page, target: Locator, key: "Enter" | "Space"): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press(key);
}

export async function requestCodeAndSignIn(page: Page, email: string): Promise<void> {
  await typeInto(page, page.locator("#signin-email"), email);
  await page.keyboard.press("Enter");
  await expect(page.locator("#signin-code")).toBeVisible();
  const code = latestEmailText(email).match(/\b(\d{6})\b/)?.[1] ?? "";
  await typeInto(page, page.locator("#signin-code"), code);
  await page.keyboard.press("Enter");
}

export function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

/** A browser already signed in as a seeded person. Gate 1 covers signing in itself. */
export async function openAs(browser: Browser, personId: string, options: BrowserContextOptions = {}, lang = "en") {
  const token = crypto.randomBytes(32).toString("base64url");
  await ownerQuery(
    `INSERT INTO auth_sessions (person_id, token_hash, expires_at, mfa_verified_at) VALUES ($1, $2, now() + INTERVAL '1 hour', now())`,
    [personId, crypto.createHash("sha256").update(token).digest("hex")]
  );
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:3010", ...options });
  await context.addCookies([
    { name: "__Host-aic_session", value: token, url: "https://127.0.0.1:3010", secure: true, httpOnly: true, sameSite: "Lax" },
    // The development server, which cannot use a cookie that needs https.
    { name: "aic_session", value: token, url: "http://127.0.0.1:3011", httpOnly: true, sameSite: "Lax" },
    { name: "aic_lang", value: lang, url: "http://127.0.0.1:3010" },
  ]);
  return { context, page: await context.newPage() };
}
