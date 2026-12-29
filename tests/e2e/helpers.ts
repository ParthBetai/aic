import crypto from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Browser, type BrowserContextOptions, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";
import { readLocalInbox } from "@/lib/email";
import { GUIDE_OFF, guideCookie } from "@/lib/guide";
import { testDbUrls } from "../support/test-db";

/** For someone who has stopped the walkthrough. Without it, the first visit to each page opens it. */
export const shownAround = (personId: string) => ({ name: guideCookie(personId), value: GUIDE_OFF, url: "http://127.0.0.1:3010" });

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
  // Not the loading screen that comes first.
  await expect(page.locator("main h1").first()).toBeVisible();
  const width = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    window: window.innerWidth,
  }));
  expect(width.content, `sideways scroll on ${label}`).toBeLessThanOrEqual(width.window);
  // A colour measured halfway through a hover is not a colour anyone reads.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((animation) => animation.finished)));
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.html} ${n.failureSummary ?? ""}`).join(", ")}`),
    `accessibility on ${label}`
  ).toEqual([]);
  if (shotPath) await saveShot(page, shotPath);
}

/** Pictures are evidence for a gate. An ordinary run leaves the saved ones alone. */
export async function saveShot(page: Page, path: string): Promise<void> {
  if (!process.env.SAVE_SHOTS) return;
  // The browser cannot picture more than 16,384 pixels at once.
  const fullPage = await page.evaluate(() => document.documentElement.scrollHeight * window.devicePixelRatio < 16_000);
  await page.screenshot({ path, fullPage });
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
  const [known] = await ownerQuery<{ id: string }>("SELECT person_id AS id FROM contact_emails WHERE email_normalized = $1", [email.toLowerCase()]);
  if (known) await page.context().addCookies([shownAround(known.id)]);
  await typeInto(page, page.locator("#signin-email"), email);
  // Enter does nothing until the page can act on it, so that nothing typed is lost.
  await expect(page.locator("main form button[type=submit]")).toBeEnabled();
  // The page answers before the email goes out, so wait for one that was not there before.
  const newest = () => readLocalInbox().find((message) => message.to.toLowerCase() === email.toLowerCase())?.id;
  const before = newest();
  await page.keyboard.press("Enter");
  await expect(page.locator("#signin-code")).toBeFocused();
  await expect.poll(newest).not.toBe(before);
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

/** For afterEach. A page left open keeps asking the server for changes and slows every test after it. */
export async function closePages({ browser }: { browser: Browser }): Promise<void> {
  await Promise.all(browser.contexts().map((context) => context.close()));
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
    shownAround(personId),
  ]);
  return { context, page: await context.newPage() };
}

/** English words a Hindi reader could meet on this page, leaving out initials, names and whatever people typed themselves. */
export async function englishWords(page: Page): Promise<string[]> {
  const shown = await page.evaluate(() => {
    const texts = [document.title];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const parent = walker.currentNode.parentElement;
      if (parent && !["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(parent.tagName)) texts.push(walker.currentNode.nodeValue ?? "");
    }
    for (const element of document.querySelectorAll("[aria-label], [placeholder], [title], [alt]")) {
      for (const name of ["aria-label", "placeholder", "title", "alt"]) texts.push(element.getAttribute(name) ?? "");
    }
    return texts.join(" ");
  });
  const [typed] = await ownerQuery<{ words: string }>(
    `SELECT concat_ws(' ',
       (SELECT string_agg(full_name, ' ') FROM profiles), (SELECT string_agg(email, ' ') FROM contact_emails),
       (SELECT string_agg(email_normalized, ' ') FROM invitations),
       (SELECT string_agg(concat_ws(' ', name, synopsis), ' ') FROM startups), (SELECT string_agg(name, ' ') FROM cohorts),
       (SELECT string_agg(concat_ws(' ', title, plan, place_or_link, cancel_reason), ' ') FROM sessions),
       (SELECT string_agg(reason, ' ') FROM session_changes), (SELECT string_agg(body, ' ') FROM session_notes),
       (SELECT string_agg(action, ' ') FROM next_actions), (SELECT string_agg(concat_ws(' ', need, decline_reason), ' ') FROM specialist_requests),
       (SELECT string_agg(concat_ws(' ', headline, expertise::text), ' ') FROM mentor_profiles), (SELECT string_agg(body, ' ') FROM report_notes),
       (SELECT string_agg(concat_ws(' ', detail, answer), ' ') FROM data_requests), (SELECT string_agg(concat_ws(' ', version, body), ' ') FROM notices),
       (SELECT string_agg(override_reason, ' ') FROM mentor_assignments)) AS words`
  );
  const known = new Set([...(typed?.words.match(/[A-Za-z]+/g) ?? []), "AIC", "Workspace", "English", "PDF", "Chrome", "Android", "seed", "loaded"]);
  return [...new Set(shown.replace(/\[[^\]]*\]/g, "").match(/[A-Za-z]{3,}/g) ?? [])].filter((word) => !known.has(word));
}
