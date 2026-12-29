import fs from "node:fs";
import { expect, test } from "@playwright/test";
import { readLocalInbox } from "@/lib/email";
import { SERVER_LOG } from "../../playwright.config";
import { openAs, ownerQuery } from "./helpers";

const person = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ADMIN, SUNITA, FARHAN] = [person(1), person(11), person(21)];

const PAGES = [
  ["sign in", null, "/sign-in"],
  ["today", ADMIN, "/today"],
  ["journeys", ADMIN, "/journeys"],
  ["startups", ADMIN, "/startups"],
  ["people", ADMIN, "/people"],
  ["reports", ADMIN, "/reports"],
  ["mentor home", SUNITA, "/home"],
  ["wrap-up", SUNITA, "/sessions/60000000-0000-4000-8000-000000000004/wrap-up"],
  ["session room", SUNITA, "/sessions/60000000-0000-4000-8000-000000000001"],
  ["my time", SUNITA, "/my-time"],
  ["founder startup", FARHAN, "/startups/30000000-0000-4000-8000-000000000001"],
  ["my data", FARHAN, "/my-data"],
] as const;

type Measured = Window & { main: number; moved: number; slowestTap: number };

test.describe.configure({ mode: "serial" });

test("on a mid-range phone on 4G, pages show in 2 seconds, stay still and answer a tap in 200 ms", async ({ browser }) => {
  test.setTimeout(150_000);
  const results: string[] = [];
  for (const [name, who, url] of PAGES) {
    const { context, page } = await openAs(browser, who ?? ADMIN, { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
    if (!who) await context.clearCookies();
    const phone = await context.newCDPSession(page);
    // The middle phone and the 4G that Chrome's own tools use: four times slower, 9 Mbit/s, 165 ms there and back.
    await phone.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await phone.send("Network.emulateNetworkConditions", {
      offline: false, latency: 165, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8,
    });
    await page.addInitScript(() => {
      const seen = window as unknown as Measured;
      Object.assign(seen, { main: 0, moved: 0, slowestTap: 0 });
      new PerformanceObserver((list) => list.getEntries().forEach((entry) => (seen.main = entry.startTime)))
        .observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((list) => list.getEntries().forEach((entry) => {
        const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
        if (!shift.hadRecentInput) seen.moved += shift.value;
      })).observe({ type: "layout-shift", buffered: true });
      new PerformanceObserver((list) => list.getEntries().forEach((entry) => {
        if ((entry as PerformanceEntry & { interactionId: number }).interactionId) seen.slowestTap = Math.max(seen.slowestTap, entry.duration);
      })).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
    });
    await page.goto(url, { waitUntil: "load" });
    await page.waitForTimeout(1000);
    const { main, moved } = await page.evaluate(() => ({ main: (window as unknown as Measured).main, moved: (window as unknown as Measured).moved }));
    // Something that answers on the page itself: a field, or a part that folds open.
    const target = page.locator("main").locator("summary, input:not([type=checkbox]), textarea, button").first();
    if (await target.count()) await target.tap();
    if (name === "startups") await page.getByLabel("Search").pressSequentially("ka");
    await page.waitForTimeout(400);
    const tap = await page.evaluate(() => (window as unknown as Measured).slowestTap);
    results.push(`${name}: main content ${Math.round(main)} ms, movement ${moved.toFixed(3)}, slowest answer ${Math.round(tap)} ms`);
    expect.soft(main, `main content on ${name}`).toBeGreaterThan(0);
    expect.soft(main, `main content on ${name}`).toBeLessThan(2000);
    expect.soft(moved, `movement on ${name}`).toBeLessThan(0.01);
    expect.soft(tap, `answer on ${name}`).toBeLessThan(200);
    await context.close();
  }
  if (process.env.SAVE_SHOTS) fs.writeFileSync("docs/screenshots/gate3/speed.txt", `${results.join("\n")}\n`);
  else console.warn(results.join("\n"));
});

test("logs and emails hold no names, addresses, phone numbers or notes", async () => {
  const [personal] = await ownerQuery<{ people: string[]; written: string[] }>(
    `SELECT (SELECT array_agg(x) FROM (SELECT full_name AS x FROM profiles WHERE full_name <> '—' UNION SELECT email FROM contact_emails UNION SELECT phone FROM contact_phones) a) AS people,
            (SELECT array_agg(x) FROM (SELECT body AS x FROM session_notes WHERE body <> '' UNION SELECT title FROM sessions UNION SELECT action FROM next_actions UNION SELECT name FROM startups) b) AS written`
  );
  const secret = [...(personal?.people ?? []), ...(personal?.written ?? [])];
  expect(secret.length).toBeGreaterThan(50);
  const find = (text: string) => secret.filter((value) => text.toLowerCase().includes(value.toLowerCase()));
  const log = fs.readFileSync(SERVER_LOG, "utf8");
  expect(log.length).toBeGreaterThan(0);
  expect(find(log)).toEqual([]);
  const inbox = readLocalInbox(Infinity);
  expect(inbox.length).toBeGreaterThan(10);
  for (const email of inbox) expect(find(`${email.subject}\n${email.text}`), email.subject).toEqual([]);
});
