import crypto from "node:crypto";
import fs from "node:fs";
import { expect, test, type Browser } from "@playwright/test";
import { computeTotpCode } from "@/lib/crypto";
import { readLocalInbox } from "@/lib/email";
import { formatIstDate, formatIstDay, istDay } from "@/lib/format";
import { checkPage, closePages, englishWords, latestEmailText, openAs, ownerQuery, requestCodeAndSignIn, shownAround } from "./helpers";

test.afterEach(closePages);

const SHOTS = "docs/screenshots/gate3";
const person = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const desktop = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 360, height: 800 } };

/** A manager, mentor, founder and startup of their own, so nothing another test does appears on their pages. */
async function ownStartup(n: number, name: string) {
  const [manager, mentor, founder] = [person(n), person(n + 1), person(n + 2)];
  const [startup, assignment] = [crypto.randomUUID(), crypto.randomUUID()];
  await ownerQuery(
    `INSERT INTO profiles (id, full_name, role, status, adult_confirmed_at) VALUES
       ($1, 'Test Manager', 'portfolio_manager', 'active', now()), ($2, 'Test Mentor', 'mentor', 'active', now()),
       ($3, 'Test Founder', 'founder', 'active', now())`,
    [manager, mentor, founder]
  );
  await ownerQuery(
    `INSERT INTO contact_emails (person_id, email, email_normalized) SELECT p.id, e.email, e.email
     FROM profiles p, LATERAL (SELECT 'person' || $4::int || p.role || '@aic.test.invalid' AS email) e
     WHERE p.id IN ($1, $2, $3)`,
    [manager, mentor, founder, n]
  );
  await ownerQuery(
    `INSERT INTO startups (id, name, cohort_id, stage, vertical, product_status, portfolio_manager_id)
     VALUES ($1, $2, '20000000-0000-4000-8000-000000000001', 'incubation', 'Social Business', 'prototype', $3)`,
    [startup, name, manager]
  );
  await ownerQuery(`INSERT INTO startup_members (startup_id, founder_id) VALUES ($1, $2)`, [startup, founder]);
  await ownerQuery(
    `INSERT INTO mentor_assignments (id, startup_id, mentor_id, kind, starts_on, ends_on, status)
     VALUES ($1, $2, $3, 'anchor', CURRENT_DATE - 60, CURRENT_DATE - 60 + INTERVAL '7 months', 'active')`,
    [assignment, startup, mentor]
  );
  const addSession = async (title: string, start: string) => {
    const id = crypto.randomUUID();
    await ownerQuery(
      `INSERT INTO sessions (id, assignment_id, title, starts_at, duration_minutes, mode, place_or_link, scheduled_by)
       VALUES ($1, $2, $3, now() + $4::interval, 30, 'in person', 'AIC Room 1', $5)`,
      [id, assignment, title, start, manager]
    );
    return id;
  };
  return { manager, mentor, founder, startup, addSession, mentorEmail: `person${n}mentor@aic.test.invalid` };
}

for (const [view, tag, n] of [[desktop, "1440", 200], [phone, "360", 210]] as const) {
  test(`a manager clears three Today items without leaving the page at ${tag}`, async ({ browser }) => {
    const own = await ownStartup(n, `Clearwater Test ${tag}`);
    const unanswered = await own.addSession("Tank survey", "-4 days");
    const missed = await own.addSession("Pump review", "-3 days");
    const moved = await own.addSession("Filter pricing", "-1 day");
    // Free for one quarter of an hour a week, so the suggested time is outside it.
    await ownerQuery(
      `INSERT INTO mentor_availability (mentor_id, kind, weekday, start_time, end_time) VALUES ($1, 'recurring', 0, '03:00', '03:15')`,
      [own.mentor]
    );
    await ownerQuery(`UPDATE sessions SET suggested_starts_at = now() + INTERVAL '6 days' WHERE id = $1`, [moved]);

    const { page } = await openAs(browser, own.manager, view);
    await page.goto("/today");
    const items = page.locator("section[aria-labelledby=decisions-heading] > ul > li");
    await expect(items).toHaveCount(3);
    await expect(items.nth(0)).toContainText("Tank survey");
    await checkPage(page, `today with work ${tag}`, `${SHOTS}/today-three-items-${tag}.png`);

    await items.nth(0).getByRole("button", { name: "Send a reminder" }).click();
    await expect(items.nth(0).getByText("Test Mentor has been reminded.")).toBeFocused();
    expect(latestEmailText(own.mentorEmail)).toContain(`/sessions/${unanswered}`);
    expect(latestEmailText(own.mentorEmail)).not.toContain("Clearwater");

    await items.nth(1).getByRole("button", { name: "They did not meet" }).click();
    await expect(items.nth(1).getByText("Marked as missed.")).toBeVisible();
    await items.nth(1).getByRole("button", { name: "Undo" }).click();
    await expect(items.nth(1).getByRole("button", { name: "They did not meet" })).toBeVisible();
    expect(await ownerQuery("SELECT status FROM sessions WHERE id = $1", [missed])).toEqual([{ status: "planned" }]);
    await items.nth(1).getByRole("button", { name: "They did not meet" }).click();
    await expect(items.nth(1).getByText("Marked as missed.")).toBeVisible();

    await items.nth(2).getByRole("button", { name: "Confirm new time" }).click();
    await expect(items.nth(2).getByText("outside the times this mentor has shared", { exact: false })).toBeVisible();
    await items.nth(2).getByRole("button", { name: "Move anyway" }).click();
    await expect(items.nth(2).getByText("New time confirmed.", { exact: false })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/today");
    await checkPage(page, `today resolved ${tag}`, `${SHOTS}/today-resolved-${tag}.png`);

    await page.reload();
    await expect(page.locator(".field").getByText("Nothing is waiting for you.")).toBeVisible();
    await expect(page.getByRole("region", { name: "Waiting for you" })).toContainText("You are up to date.");
    // The time that was confirmed stands under its own day.
    const [planned] = await ownerQuery<{ at: Date }>("SELECT starts_at AS at FROM sessions WHERE id = $1", [moved]);
    const day = page.getByRole("region", { name: "Next sessions" }).getByRole("listitem").filter({ hasText: "Filter pricing" });
    await expect(day.getByRole("heading")).toHaveText(formatIstDay(planned?.at ?? "", "en-IN"));
    await expect(day).toContainText(`Clearwater Test ${tag}, Test Mentor, `);
    await expect(day.getByRole("link", { name: "Filter pricing" })).toHaveAttribute("href", `/sessions/${moved}`);
    await expect(page.getByText("Test Mentor was reminded on", { exact: false })).toBeVisible();
    await checkPage(page, `today clear ${tag}`, `${SHOTS}/today-clear-${tag}.png`);

    // Two people press the button on the same day: one email.
    const before = await ownerQuery("SELECT 1 FROM reminders WHERE session_id = $1", [unanswered]);
    const status = await page.evaluate(
      async (url) => (await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status,
      `/api/sessions/${unanswered}/nudge`
    );
    expect(status).toBe(200);
    expect(await ownerQuery("SELECT 1 FROM reminders WHERE session_id = $1", [unanswered])).toHaveLength(before.length);

    // A page left open from before the mentor answered must not undo that answer.
    await ownerQuery("UPDATE sessions SET status = 'held' WHERE id = $1", [unanswered]);
    const late = await page.evaluate(
      async (url) => (await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"status":"missed","from":"planned"}' })).status,
      `/api/sessions/${unanswered}/outcome`
    );
    expect(late).toBe(403);
    expect(await ownerQuery("SELECT status FROM sessions WHERE id = $1", [unanswered])).toEqual([{ status: "held" }]);
  });
}

test("mentor and founder homes start with what they owe, and clear when done", async ({ browser }) => {
  const own = await ownStartup(220, "Homepage Test");
  const past = await own.addSession("Kiln trial", "-2 hours");
  await own.addSession("Glaze review", "3 days");
  await ownerQuery(`INSERT INTO next_actions (session_id, action, owner_id, due_on) VALUES ($1, 'Order two more kilns', $2, CURRENT_DATE + 3)`, [past, own.founder]);

  const mentor = (await openAs(browser, own.mentor, phone)).page;
  await mentor.goto("/");
  await expect(mentor).toHaveURL(/\/home$/);
  await expect(mentor.locator("main h2").first()).toHaveText("Notes to write");
  await checkPage(mentor, "mentor home", `${SHOTS}/home-mentor-owes-360.png`);
  await mentor.getByRole("link", { name: "Write the notes: Kiln trial" }).click();
  await mentor.getByRole("button", { name: "No, they didn't come" }).click();
  await expect(mentor.getByText("The session is marked as missed.", { exact: false })).toBeVisible();
  await mentor.goto("/home");
  await expect(mentor.getByText("You have written the notes of every session.")).toBeVisible();

  const founder = (await openAs(browser, own.founder, phone)).page;
  await founder.goto("/home");
  await expect(founder.getByText("Glaze review")).toBeVisible();
  await founder.getByRole("button", { name: "Mark done: Order two more kilns" }).click();
  await expect(founder.getByRole("button", { name: "Undo: Order two more kilns" })).toBeVisible();
  await founder.reload();
  await expect(founder.getByText("You have nothing to do right now.")).toBeVisible();
  await checkPage(founder, "founder home", `${SHOTS}/home-founder-clear-360.png`);
  await founder.goto("/today");
  await expect(founder.getByRole("heading", { name: "You cannot see this page" })).toBeVisible();
});

test("a request goes from a founder to a mentor who accepts, and comes back when one stays silent", async ({ browser }) => {
  const own = await ownStartup(230, "Lantern Test");
  const need = "Need help writing a compliance checklist for hospital pilots.";
  const founder = (await openAs(browser, own.founder, phone)).page;
  await founder.goto("/home");
  await founder.locator("main").getByRole("link", { name: "Ask for help" }).click();
  await founder.getByLabel("What do you need help with?").fill(need);
  await founder.getByRole("button", { name: "Ask for help" }).click();
  await expect(founder.getByText("AIC is looking for a mentor.")).toBeVisible();
  await checkPage(founder, "help", `${SHOTS}/request-1-founder-360.png`);

  const pm = (await openAs(browser, own.manager, desktop)).page;
  await pm.goto("/today");
  await pm.getByRole("link", { name: "Choose a mentor: Lantern Test has asked for help" }).click();
  await expect(pm.getByText(need)).toBeVisible();
  await expect(pm.getByText("Knows about compliance, pilots, which the request mentions.")).toBeVisible();
  await checkPage(pm, "find a mentor", `${SHOTS}/request-2-find-1440.png`);
  await pm.getByRole("button", { name: "Propose Meera" }).click();
  await expect(pm.getByText("An admin decides next.", { exact: false })).toBeVisible();

  const admin = (await openAs(browser, person(1), desktop)).page;
  await admin.goto("/today");
  await admin.getByRole("button", { name: /^Approve and ask Meera: .*Lantern Test/ }).click();
  await expect(admin.getByText(/^Meera .* has been asked/)).toBeVisible();
  const [request] = await ownerQuery<{ id: string }>("SELECT id FROM specialist_requests WHERE startup_id = $1", [own.startup]);
  expect(latestEmailText("meera@aic.test.invalid")).toMatch(/\/home$/);
  expect(latestEmailText("meera@aic.test.invalid")).not.toContain("Lantern");

  const meera = (await openAs(browser, person(13), phone)).page;
  await meera.goto("/home");
  await expect(meera.getByText(need)).toBeVisible();
  expect(await meera.content()).not.toContain("Lantern");
  await checkPage(meera, "invitation", `${SHOTS}/request-3-invitation-360.png`);

  // Two days pass without a word: it is back with the manager, and Meera's place goes to someone else.
  await ownerQuery("UPDATE mentor_assignments SET invited_at = now() - INTERVAL '49 hours' WHERE specialist_request_id = $1", [request?.id]);
  await pm.goto("/today");
  await pm.getByRole("link", { name: /^Choose a mentor: Meera .* has not answered about helping Lantern Test$/ }).click();
  await expect(pm.getByRole("heading", { name: "Find a mentor", exact: true })).toBeVisible();
  await expect(pm.getByRole("button", { name: "Propose Meera" })).toHaveCount(0);
  await checkPage(pm, "find another mentor", `${SHOTS}/request-4-returned-1440.png`);
  await pm.getByRole("button", { name: "Propose Sunita" }).click();
  await expect(pm.getByText("An admin decides next.", { exact: false })).toBeVisible();
  await meera.getByRole("button", { name: `Accept: ${need}` }).click();
  await expect(meera.getByText("This invitation is no longer open.", { exact: false })).toBeVisible();

  await admin.goto(`/requests/${request?.id}`);
  await checkPage(admin, "approve", `${SHOTS}/request-5-approve-1440.png`);
  await admin.getByRole("button", { name: "Approve and ask Sunita" }).click();
  await expect(admin.getByText("was asked on", { exact: false })).toBeVisible();

  const sunita = (await openAs(browser, person(11), phone)).page;
  await sunita.goto("/home");
  await sunita.getByRole("button", { name: `Accept: ${need}` }).click();
  await expect(sunita.getByRole("link", { name: "Lantern Test" })).toBeVisible({ timeout: 15_000 });
  await founder.goto("/help");
  await expect(founder.getByText("Sunita Rao is helping you with this.")).toBeVisible();
  await founder.goto("/home");
  await expect(founder.getByText("Sunita Rao")).toBeVisible();
  // A specialist gets no figures, on the page or from the server.
  await sunita.getByRole("link", { name: "Lantern Test" }).click();
  await expect(sunita.getByRole("heading", { level: 1, name: "Lantern Test" })).toBeVisible();
  await expect(sunita.getByText("Figures", { exact: true })).toHaveCount(0);
});

test("a mentor says yes to speaking, and speaks in three languages", async ({ browser }) => {
  const own = await ownStartup(240, "Harbour Test");
  await ownerQuery("UPDATE profiles SET full_name = 'Farhan Test' WHERE id = $1", [own.founder]);
  const session = await own.addSession("Price review", "-1 hour");
  const { page } = await openAs(browser, own.mentor, phone);
  await page.goto(`/sessions/${session}/wrap-up`);
  await page.getByRole("button", { name: "Yes, we met" }).click();
  const notes = page.getByLabel("Shared notes");
  await notes.fill("Typed first.");

  // The question comes on its own, once, and neither answer is chosen beforehand. Yes does not start the microphone.
  await page.getByRole("button", { name: "Speak" }).click();
  await expect(page.getByRole("heading", { name: "Turn your speech into text?" })).toBeVisible();
  await checkPage(page, "speech question", `${SHOTS}/speak-1-question-360.png`);
  await page.getByRole("button", { name: "Yes, turn it into text" }).click();
  await expect(page.getByText("Press Speak when you are ready.", { exact: false })).toBeVisible();
  await expect(page.getByText("Listening", { exact: true })).toHaveCount(0);

  const level = page.locator("[class*=levelBar]");
  const speak = async (language: string) => {
    await page.getByLabel("Language you will speak").selectOption({ label: language });
    await page.getByRole("button", { name: "Speak" }).click();
    await expect(page.getByText("Listening", { exact: true })).toBeVisible();
    // The pretend microphone beeps once a second, so the bar has to move.
    await expect.poll(() => level.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a), { intervals: [30] }).toBeGreaterThan(0);
  };
  await speak("English");
  // Moving on now would lose what is being said.
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
  await checkPage(page, "listening", `${SHOTS}/speak-2-listening-360.png`);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Nothing was added.")).toBeVisible();
  await expect(notes).toHaveValue("Typed first.");

  for (const [language, words] of [["हिन्दी", "दाम की सूची भेजेंगे।"], ["বাংলা", "দামের তালিকা পাঠাবেন।"], ["English", "Farhan will send the price list by 15 January."]] as const) {
    await speak(language);
    await page.getByRole("button", { name: "Done" }).click();
    await expect(notes).toHaveValue(new RegExp(`^Typed first\\. .*${words.replaceAll(".", "\\.")}$`));
  }
  await checkPage(page, "words added", `${SHOTS}/speak-3-words-360.png`);
  await page.reload();
  await page.getByRole("button", { name: "Yes, we met" }).click();
  await expect(page.getByLabel("Language you will speak")).toHaveValue("en");

  // The words name a founder and a date, so both are filled in and still wait for the mentor.
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.locator("#wrap-action")).toHaveValue("Farhan will send the price list by 15 January.");
  await expect(page.getByRole("button", { name: "Farhan Test" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#wrap-due")).toHaveValue(/-01-15$/);
  expect(await ownerQuery("SELECT 1 FROM next_actions WHERE session_id = $1", [session])).toEqual([]);
  await checkPage(page, "filled in", `${SHOTS}/speak-4-filled-in-360.png`);

  // Saying no elsewhere stops it at once, even on a page already open.
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await ownerQuery(
    `INSERT INTO consents (person_id, purpose, notice_version, choice, recorded_at) VALUES ($1, 'speech_to_text', '1.0-draft', 'withdrawn', now())`,
    [own.mentor]
  );
  await speak("English");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Speaking is turned off for you.", { exact: false })).toBeVisible();
});

test("typing works when the microphone is blocked, the service is down, or speech is off", async ({ browser }) => {
  const own = await ownStartup(250, "Quarry Test");
  const session = await own.addSession("Site review", "-1 hour");
  await ownerQuery(`INSERT INTO consents (person_id, purpose, notice_version, choice) VALUES ($1, 'speech_to_text', '1.0-draft', 'granted')`, [own.mentor]);
  const { page } = await openAs(browser, own.mentor, desktop);
  await page.goto(`/sessions/${session}`);
  const notes = page.getByLabel("Shared notes");
  // What a browser answers when the person has said no to the microphone.
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  await page.getByRole("button", { name: "Speak" }).click();
  await expect(page.getByText("The microphone is not available.", { exact: false })).toBeVisible();
  await notes.fill("Typed while blocked.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  await page.reload();
  await page.route("**/api/speech", (route) => route.abort());
  await page.getByRole("button", { name: "Speak" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Your words could not be turned into text.", { exact: false })).toBeVisible();
  await expect(notes).toHaveValue("Typed while blocked.");
  await page.unroute("**/api/speech");

  // In the session room, words that name a day also fill in an action, and it waits for the mentor.
  await page.getByRole("button", { name: "Speak" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("An action was filled in from your words.", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Due date", { exact: true })).toHaveValue(/-01-15$/);
  await checkPage(page, "room with spoken action", `${SHOTS}/speak-5-room-1440.png`);

  await page.goto(`http://127.0.0.1:3011/sessions/${session}`);
  await expect(notes).toBeEditable();
  await expect(notes).toHaveValue(/^Typed while blocked\./);
  await expect(page.getByRole("button", { name: "Speak" })).toHaveCount(0);
});

test("a connection that drops during a background refresh leaves the page as it was", async ({ browser }) => {
  const own = await ownStartup(260, "Lighthouse Test");
  const session = await own.addSession("Lamp review", "-1 hour");
  const { page, context } = await openAs(browser, own.mentor, phone);
  await page.goto(`/sessions/${session}/wrap-up`);
  await page.getByRole("button", { name: "Yes, we met" }).click();
  await page.getByLabel("Shared notes").fill("Half a thought");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  let cut = 0;
  await page.route("**/*", async (route) => {
    if (route.request().headers()["rsc"] !== "1") return route.fallback();
    cut += 1;
    await context.setOffline(true);
    return route.abort("internetdisconnected");
  });
  await ownerQuery("UPDATE sessions SET place_or_link = 'AIC Room 9' WHERE id = $1", [session]);
  await expect.poll(() => cut, { timeout: 15_000 }).toBeGreaterThan(0);
  await expect(page.getByText("You are offline.", { exact: false })).toBeVisible();
  await page.getByLabel("Shared notes").fill("Half a thought, finished.");
  await page.unroute("**/*");
  await context.setOffline(false);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Next" })).toBeVisible();
});

test("the monthly report prints the same figures as the dashboard, with a note from a person", async ({ browser }) => {
  const own = await ownStartup(270, "Orchard Test");
  await own.addSession("Yield review", "-1 hour");
  const month = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 7);
  const { page } = await openAs(browser, own.manager, desktop);
  await page.goto(`/reports?month=${month}`);
  await page.getByText("Write a note", { exact: true }).click();
  await page.getByLabel("Note for this month").fill("One yield review is waiting for its notes.");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("Test Manager, ", { exact: false }).last()).toBeVisible();
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute("data-printed", "yes");
  });
  await page.getByRole("button", { name: "Print or save as PDF" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", "yes");
  expect(await ownerQuery("SELECT action FROM audit_log WHERE actor_id = $1 AND record_type = 'report'", [own.manager])).toEqual([
    { action: "report_exported" },
  ]);

  const cells = () => page.locator("table td, table tbody th").allInnerTexts();
  const onScreen = await cells();
  expect(onScreen).toContain("1");
  await page.emulateMedia({ media: "print" });
  expect(await cells()).toEqual(onScreen);
  await expect(page.getByText("One yield review is waiting for its notes.").first()).toBeVisible();
  for (const hidden of [page.locator("header"), page.getByRole("button"), page.getByRole("navigation")]) {
    await expect(hidden.filter({ visible: true })).toHaveCount(0);
  }
  const pdf = await page.pdf({ preferCSSPageSize: true, ...(process.env.SAVE_SHOTS ? { path: `${SHOTS}/report-en.pdf` } : {}) });
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  // The paper is 182 mm wide inside its margins, and 210 mm with them, which is the width the layout rules go by.
  for (const width of [687, 794]) {
    await page.setViewportSize({ width, height: 1000 });
    const cutOff = await page.locator("table").evaluateAll((tables) =>
      tables.filter((table) => table.scrollWidth > (table.parentElement?.clientWidth ?? 0)).length
    );
    expect(cutOff, `tables cut off at ${width}`).toBe(0);
    expect((await page.locator("main").boundingBox())?.width, `text squeezed at ${width}`).toBeGreaterThan(width - 40);
  }

  // The admin reads it, and a manager who looks after other startups does not.
  const admin = (await openAs(browser, person(1), desktop, "hi")).page;
  await admin.goto(`/reports?month=${month}`);
  await expect(admin.getByText("One yield review is waiting for its notes.")).toBeVisible();
  if (process.env.SAVE_SHOTS) await admin.pdf({ preferCSSPageSize: true, path: `${SHOTS}/report-hi.pdf` });
  const other = (await openAs(browser, person(2), desktop)).page;
  await other.goto(`/reports?month=${month}`);
  await expect(other.getByRole("heading", { name: "What happened this month" })).toBeVisible();
  await expect(other.getByText("One yield review is waiting for its notes.")).toHaveCount(0);
});

test("a person sees, corrects, downloads and controls their own data", async ({ browser }) => {
  const own = await ownStartup(280, "Lantern Test");
  const { page } = await openAs(browser, own.founder, phone);
  await page.goto("/me");
  await page.getByRole("main").getByRole("link", { name: "My data" }).click();
  await page.getByLabel("Phone number").fill("12");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Enter a phone number like", { exact: false })).toBeVisible();
  await page.getByLabel("Phone number").fill("98765 43210");
  await page.getByLabel("Full name").fill("Lakshmi Test Venkataraghavan");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Changes saved.")).toBeVisible();

  const choices = () => ownerQuery("SELECT purpose, choice FROM consents WHERE person_id = $1 ORDER BY recorded_at", [own.founder]);
  await page.getByRole("button", { name: "Turn on phone reminders" }).click();
  await page.getByRole("button", { name: "Turn off phone reminders" }).click();
  await expect(page.getByRole("button", { name: "Turn on phone reminders" })).toBeVisible();
  expect(await choices()).toEqual([
    { purpose: "phone_reminders", choice: "granted" },
    { purpose: "phone_reminders", choice: "withdrawn" },
  ]);

  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download my data" }).click(),
  ]);
  const data = JSON.parse(fs.readFileSync(await file.path(), "utf8")) as { account: { name: string }; phone: string };
  expect(data).toMatchObject({ account: { name: "Lakshmi Test Venkataraghavan" }, phone: "98765 43210" });
  expect(JSON.stringify(data)).not.toContain(own.mentorEmail);
  expect(await ownerQuery("SELECT action FROM audit_log WHERE record_id = $1 AND action = 'data_exported'", [own.founder])).toHaveLength(1);
});

test("each kind of data request goes from the person to a finished answer", async ({ browser }) => {
  const own = await ownStartup(290, "Meadow Test");
  await own.addSession("Seed planning", "2 days");
  const personal = (await openAs(browser, own.mentor, desktop)).page;
  const admin = (await openAs(browser, person(1), desktop)).page;
  const ask = async (type: string, detail: string) => {
    await personal.goto("/my-data");
    await personal.getByLabel("What you need", { exact: true }).selectOption(type);
    await personal.getByLabel("Tell us what you need").fill(detail);
    await personal.getByRole("button", { name: "Send request" }).click();
    await expect(personal.getByText("Request sent.", { exact: false })).toBeVisible();
    const [row] = await ownerQuery<{ id: string; days: number }>(
      `SELECT id, due_on - (now() AT TIME ZONE 'Asia/Kolkata')::date AS days FROM data_requests WHERE person_id = $1 AND type = $2`,
      [own.mentor, type]
    );
    expect(row?.days).toBe(30);
    await admin.goto("/today");
    await admin.locator(`a[href="/data-requests/${row?.id}"]`).click();
    await expect(admin.getByRole("heading", { name: "What to do" })).toBeVisible();
    await expect(admin.getByText(detail)).toBeVisible();
    return `/data-requests/${row?.id}`;
  };
  const finish = async (address: string, answer: string) => {
    await admin.goto(address);
    await admin.getByLabel("What you did").fill(answer);
    await admin.getByRole("button", { name: "Mark as done" }).click();
    await expect(admin.getByRole("heading", { name: "Done on", exact: false })).toBeVisible();
    expect(latestEmailText("corrected290@aic.test.invalid")).toContain("/my-data");
    expect(latestEmailText("corrected290@aic.test.invalid")).not.toContain(answer);
    await personal.goto("/my-data");
    await expect(personal.getByText(`Answer: ${answer}`)).toBeVisible();
  };

  const correct = await ask("correct", "My email is wrong.");
  await admin.getByRole("link", { name: "Open their account" }).click();
  await admin.locator("#email").fill("Corrected290@aic.test.invalid");
  await admin.getByRole("button", { name: "Save changes" }).click();
  await expect(admin.getByText("Changes saved.")).toBeVisible();
  await finish(correct, "Email corrected.");

  const copy = await ask("export", "A copy please.");
  const [file] = await Promise.all([
    admin.waitForEvent("download"),
    admin.getByRole("button", { name: "Download their data" }).click(),
  ]);
  expect(fs.readFileSync(await file.path(), "utf8")).toContain("Seed planning");
  await finish(copy, "Handed over in person.");

  const erase = await ask("delete", "Please delete everything.");
  await checkPage(admin, "delete request", `${SHOTS}/data-request-delete-1440.png`);
  await admin.getByRole("link", { name: "Open their account" }).click();
  await admin.getByRole("button", { name: "Close account" }).click();
  await expect(admin.getByText("Sessions still planned with them: 1.", { exact: false })).toBeVisible();
  await checkPage(admin, "close account", `${SHOTS}/close-account-1440.png`);
  await admin.getByRole("button", { name: "Yes, close it" }).click();
  await expect(admin).toHaveURL(/\/people$/);
  const told = latestEmailText("corrected290@aic.test.invalid");
  expect(told).toContain("Your name, email and phone, until");
  expect(told).toContain("Session and startup records you were part of, until");
  expect(await ownerQuery("SELECT status FROM data_requests WHERE person_id = $1 AND closed_at IS NULL", [own.mentor])).toEqual([]);
  await admin.goto(erase);
  await expect(admin.getByRole("heading", { name: "Done on", exact: false })).toBeVisible();
  await personal.goto("/my-data");
  await expect(personal).toHaveURL(/\/sign-in/);
  const founder = (await openAs(browser, own.founder, desktop)).page;
  await founder.goto("/sessions");
  await expect(founder.getByText("Test Mentor")).toHaveCount(0);
});

test("a data request can be refused with a reason, and only an admin reaches the queue", async ({ browser }) => {
  const own = await ownStartup(300, "Harbour Test");
  const [row] = await ownerQuery<{ id: string }>(
    `INSERT INTO data_requests (person_id, type, detail, due_on) VALUES ($1, 'delete', 'Remove me', CURRENT_DATE - 1) RETURNING id`,
    [own.founder]
  );
  const admin = (await openAs(browser, person(1), desktop)).page;
  await admin.goto("/data-requests");
  await expect(admin.getByRole("row", { name: /Test Founder.*late/ })).toBeVisible();
  await admin.goto(`/data-requests/${row?.id}`);
  await expect(admin.getByRole("button", { name: "Mark as done" })).toHaveCount(0);
  await admin.getByLabel("Why it is refused").fill("You asked us to wait until March.");
  await admin.getByRole("button", { name: "Refuse request" }).click();
  await expect(admin.getByRole("heading", { name: "Refused on", exact: false })).toBeVisible();
  const { page } = await openAs(browser, own.manager, desktop);
  for (const address of ["/data-requests", `/data-requests/${row?.id}`, "/people", `/people/${own.founder}`]) {
    await page.goto(address);
    await expect(page.getByRole("heading", { name: "You cannot see this page" })).toBeVisible();
  }
  const refused = await page.evaluate(
    async (urls) =>
      Promise.all(urls.map(async (url) =>
        (await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: "admin", confirmed: true, days: 30, status: "rejected", answer: "x" }) })).status
      )),
    [`/api/people/${own.founder}/close`, `/api/people/${own.founder}/role`, `/api/people/${own.founder}/export`, `/api/data-requests/${row?.id}`]
  );
  expect(refused).toEqual([403, 403, 403, 403]);
});

test("a role change warns first, then signs the person out at once", async ({ browser }) => {
  const own = await ownStartup(310, "Beacon Test");
  const theirs = (await openAs(browser, own.founder, desktop)).page;
  await theirs.goto("/home");
  const admin = (await openAs(browser, person(1), desktop)).page;
  await admin.goto(`/people/${own.founder}`);
  await admin.locator("#role").selectOption("mentor");
  await admin.getByRole("button", { name: "Change role" }).click();
  await expect(admin.getByText("Startups they are a founder of: 1.")).toBeVisible();
  await admin.getByRole("button", { name: "Change it anyway" }).click();
  await expect(admin.getByText("Role changed.", { exact: false })).toBeVisible();
  await theirs.goto("/home");
  await expect(theirs).toHaveURL(/\/sign-in/);
  await admin.goto("/people");
  await admin.getByRole("region", { name: "Recent changes" }).locator("summary").click();
  await expect(admin.getByRole("row", { name: /Changed the role: person/ }).first()).toBeVisible();
});

test("a form sent before its page is ready keeps what was typed", async ({ browser }) => {
  const { page } = await openAs(browser, person(1), desktop);
  await page.route(/\.js(\?|$)/, (route) => route.abort());
  for (const [url, label] of [["/startups/new", "Startup name"], ["/my-data", "Full name"], ["/sign-in?signedOut=1", "Email address"]] as const) {
    if (url.startsWith("/sign-in")) await page.context().clearCookies();
    await page.goto(url);
    const field = page.getByLabel(label).first();
    await field.fill("typed early");
    await field.press("Enter");
    await page.waitForTimeout(300);
    await expect(field, url).toHaveValue("typed early");
  }
});

test("a saved change whose email failed says so before moving on", async ({ browser }) => {
  const { page } = await openAs(browser, person(1), desktop);
  await page.goto("/startups/new");
  await page.route("**/api/startups", (route) =>
    route.fulfill({ json: { next: "/startups", notice: "Saved, but the email did not go out.", onward: "Continue" } })
  );
  await page.getByRole("button", { name: "Add a startup" }).click();
  await expect(page.getByText("Saved, but the email did not go out.")).toBeVisible();
  await expect(page.locator("main form")).toHaveCount(0);
  await page.getByRole("link", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/startups$/);
});

test("a Hindi reader meets no English when signing in, joining, or when something fails", async ({ browser }) => {
  const own = await ownStartup(320, "Terrace Test");
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:3010", ...phone });
  await context.addCookies([{ name: "aic_lang", value: "hi", url: "http://127.0.0.1:3010" }]);
  const page = await context.newPage();
  await page.goto("/sign-in");
  await page.locator("main form button").click();
  await expect(page.getByText("ईमेल पता ऐसे लिखें", { exact: false })).toBeVisible();
  expect((await englishWords(page)).filter((word) => !"name@example.com".includes(word))).toEqual([]);
  await page.locator("#signin-email").fill("nobody@aic.test.invalid");
  await page.locator("main form button").click();
  await page.locator("#signin-code").fill("12");
  await page.locator("main form button[type=submit]").first().click();
  await expect(page.getByText("ईमेल में आए छह अंक लिखें।")).toBeVisible();
  await page.goto("/join?token=notarealtokenbutlongenough");
  expect(await englishWords(page)).toEqual([]);

  // A link that is real, opened by someone who reads Hindi.
  const token = crypto.randomBytes(24).toString("base64url");
  await ownerQuery(
    `INSERT INTO invitations (email_normalized, token_hash, role, expires_at, invited_by) VALUES ('hindi@aic.test.invalid', $1, 'mentor', now() + INTERVAL '1 day', $2)`,
    [crypto.createHash("sha256").update(token).digest("hex"), person(1)]
  );
  await page.goto(`/join?token=${token}`);
  await page.locator("#join-adult").check();
  await page.locator("main form button").click();
  await expect(page.getByText("आगे बढ़ने के लिए इसे भरें।")).toBeVisible();
  expect(await englishWords(page)).toEqual([]);

  // A date no calendar can show makes this one person's page fail on the server.
  await ownerQuery(
    `INSERT INTO mentor_availability (mentor_id, kind, specific_date, start_time, end_time) VALUES ($1, 'unavailable_override', 'infinity', '10:00', '11:00')`,
    [own.mentor]
  );
  const mentor = (await openAs(browser, own.mentor, phone, "hi")).page;
  await mentor.goto("/my-time");
  await expect(mentor.getByRole("heading", { name: "यह पृष्ठ नहीं खुला" })).toBeVisible();
  expect(await englishWords(mentor)).toEqual([]);
  await checkPage(mentor, "failed page hi", `${SHOTS}/failed-page-hi-360.png`);
  await ownerQuery("DELETE FROM mentor_availability WHERE mentor_id = $1", [own.mentor]);
  await mentor.getByRole("button", { name: "फिर कोशिश करें" }).click();
  await expect(mentor.getByRole("heading", { name: "मेरा समय" })).toBeVisible();
  await mentor.goto("/people");
  expect(await englishWords(mentor)).toEqual([]);
});

test("a link that looks like a button stays readable under the pointer", async ({ browser }) => {
  const { page, context } = await openAs(browser, person(1), desktop);
  for (const theme of ["light", "dark"]) {
    await context.addCookies([{ name: "aic_theme", value: theme, url: "http://127.0.0.1:3010" }]);
    // One stands on the page, the other in the red at its top.
    for (const [url, name] of [["/startups", "Add a startup"], ["/startups/30000000-0000-4000-8000-000000000001", "Schedule a session"]] as const) {
      await page.goto(url);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.locator("main").getByRole("link", { name }).hover();
      await checkPage(page, `hovered button link ${name} ${theme}`);
    }
  }
});

test("the account page shows this device and the newest ones, and folds the rest", async ({ browser }) => {
  const own = await ownStartup(470, "Tamarind Test");
  const { page } = await openAs(browser, own.founder, phone);
  // All of them were used later than this one, which must be in sight all the same.
  await ownerQuery(
    `INSERT INTO auth_sessions (person_id, token_hash, expires_at, last_seen_at, user_agent_summary)
     SELECT $1, md5('device' || n), now() + INTERVAL '1 hour', now() + make_interval(mins => n), 'Device ' || n FROM generate_series(1, 7) n`,
    [own.founder]
  );
  await page.goto("/me");
  const devices = page.getByRole("region", { name: "Where you are signed in" });
  const shown = devices.getByRole("rowheader").filter({ visible: true });
  await expect(shown).toHaveCount(5);
  await expect(shown.first()).toContainText("(This device)");
  await expect(shown.nth(1)).toHaveText("Device 7");
  await devices.locator("summary", { hasText: "Show 3 more" }).click();
  await expect(shown).toHaveCount(8);
  await expect(shown.last()).toHaveText("Device 1");
  await checkPage(page, "many devices");
});

const signedIn = async (browser: Browser, id: string, view = desktop) => (await openAs(browser, id, view)).page;

test("an admin puts right a mentor's profile, free times and dates", async ({ browser }) => {
  const own = await ownStartup(330, "Juniper Test");
  await own.addSession("Kiln visit", "3 days");
  const admin = await signedIn(browser, person(1));
  await admin.goto(`/mentors/${own.mentor}`);
  await admin.getByText("Edit profile", { exact: true }).click();
  await admin.getByLabel("What they do, in one line").fill("Kiln design");
  await admin.getByLabel("Expertise").fill("kilns, glazing");
  await admin.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(admin.getByText("kilns, glazing")).toBeVisible();

  await admin.locator("summary", { hasText: "Add time" }).click();
  await admin.getByRole("main").getByLabel("Date").fill("2027-01-04");
  await admin.getByLabel("From").fill("10:00");
  await admin.getByLabel("To", { exact: false }).last().fill("12:00");
  await admin.getByRole("button", { name: "Add time" }).click();
  await expect(admin.getByText("Every Monday, 10:00 am - 12:00 pm")).toBeVisible();
  await checkPage(admin, "mentor as admin", `${SHOTS}/mentor-edit-1440.png`);
  await admin.getByRole("button", { name: "Remove: Every Monday, 10:00 am - 12:00 pm" }).click();
  await expect(admin.getByText("Every Monday, 10:00 am - 12:00 pm")).toHaveCount(0);

  const day = (ahead: number) => istDay(new Date(Date.now() + ahead * 86_400_000));
  await admin.getByText("Change dates with Juniper Test").click();
  const save = admin.getByRole("button", { name: /: Juniper Test$/ }).first();
  await admin.getByLabel("Last day").fill(day(400));
  await save.click();
  await expect(admin.getByText("Anchor support normally lasts 6 to 8 months.", { exact: false })).toBeVisible();
  await admin.getByLabel("Reason").fill("The pilot runs until next winter.");
  await save.click();
  await expect(admin.getByText(`Until ${formatIstDate(day(400), "en-IN")}`, { exact: false })).toBeVisible();
  // The session in three days would be left without a mentor.
  await admin.getByLabel("Last day").fill(day(1));
  await save.click();
  await expect(admin.getByText("Sessions planned after that day: 1. Move or cancel them.")).toBeVisible();
  await save.click();
  await expect(admin.getByText(`Until ${formatIstDate(day(1), "en-IN")}`, { exact: false })).toBeVisible();

  // Nobody else can do any of this, whatever they send.
  const mentor = await signedIn(browser, own.mentor);
  await mentor.goto("/my-time");
  const [assignment] = await ownerQuery<{ id: string }>("SELECT id FROM mentor_assignments WHERE startup_id = $1", [own.startup]);
  const answers = await mentor.evaluate(
    async ([assignmentId, other]) => {
      const send = async (url: string, body: object) =>
        (await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).status;
      return [
        await send(`/api/assignments/${assignmentId}/dates`, { startsOn: "2026-12-01", endsOn: "2027-12-01", confirmed: true }),
        await send("/api/mentor-profile", { mentorId: other, headline: "x", expertise: "x", verticals: [] }),
        await send("/api/availability", { mentorId: other, kind: "recurring", date: "2027-01-04", from: "10:00", to: "11:00" }),
      ];
    },
    [assignment?.id, person(12)]
  );
  expect(answers).toEqual([403, 403, 403]);

  await ownerQuery("UPDATE mentor_assignments SET status = 'ended' WHERE startup_id = $1", [own.startup]);
  await admin.goto(`/sessions/new?startup=${own.startup}`);
  await expect(admin.getByRole("heading", { name: "No mentor yet" })).toBeVisible();
});

test("a manager sees a phone number only while its owner agrees, and founders and mentors never do", async ({ browser }) => {
  const own = await ownStartup(340, "Larch Test");
  await ownerQuery("INSERT INTO contact_phones (person_id, phone) VALUES ($1, '+91 98765 00001'), ($2, '+91 98765 00002')", [own.founder, own.mentor]);
  await ownerQuery("INSERT INTO consents (person_id, purpose, notice_version, choice) VALUES ($1, 'phone_reminders', '1.0-draft', 'granted')", [own.founder]);
  const [manager, mentor, founder] = [await signedIn(browser, own.manager), await signedIn(browser, own.mentor), await signedIn(browser, own.founder)];
  for (const page of [manager, mentor, founder]) await page.goto(`/startups/${own.startup}`);
  await expect(manager.getByRole("link", { name: "+91 98765 00001" })).toHaveAttribute("href", "tel:+919876500001");
  expect(await manager.content()).not.toContain("98765 00002");
  for (const page of [mentor, founder]) expect(await page.content()).not.toContain("98765");
  await founder.goto("/my-data");
  await founder.getByRole("button", { name: "Turn off phone reminders" }).click();
  await expect(founder.getByRole("button", { name: "Turn on phone reminders" })).toBeVisible();
  await manager.reload();
  expect(await manager.content()).not.toContain("98765");
});

test("a mentor puts right a next action, and a finished wrap-up opened again adds nothing", async ({ browser }) => {
  const own = await ownStartup(350, "Maple Test");
  const session = await own.addSession("Order review", "-1 day");
  await ownerQuery("UPDATE sessions SET status = 'held' WHERE id = $1", [session]);
  await ownerQuery("INSERT INTO session_notes (session_id, body, author_id) VALUES ($1, 'We agreed on the order. Send the list.', $2)", [session, own.mentor]);
  const [action] = await ownerQuery<{ id: string }>(
    "INSERT INTO next_actions (session_id, action, owner_id, due_on) VALUES ($1, 'Send the list', $2, CURRENT_DATE + 3) RETURNING id",
    [session, own.mentor]
  );
  const mentor = await signedIn(browser, own.mentor, phone);
  await mentor.goto(`/sessions/${session}/wrap-up`);
  await expect(mentor.getByRole("heading", { name: "Your notes have been shared." })).toBeVisible();
  await mentor.goto(`/sessions/${session}`);
  await mentor.locator("summary", { hasText: "Change" }).click();
  await mentor.getByLabel("Who is doing it").selectOption({ label: "Test Founder" });
  await mentor.getByLabel("Due date").fill("2027-02-05");
  await checkPage(mentor, "change an action", `${SHOTS}/change-action-360.png`);
  await mentor.getByRole("button", { name: "Save changes: Send the list" }).click();
  await expect(mentor.getByText("Test Founder, due 5 Feb 2027")).toBeVisible();

  const founder = await signedIn(browser, own.founder);
  await founder.goto(`/sessions/${session}`);
  await expect(founder.getByRole("button", { name: "Mark done: Send the list" })).toBeVisible();
  await expect(founder.locator("summary")).toHaveCount(0);
  const refused = await founder.evaluate(
    async ([id, owner]) =>
      (await fetch(`/api/actions/${id}/details`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "Nothing", ownerId: owner, dueOn: "2030-01-01" }),
      })).status,
    [action?.id, own.founder]
  );
  expect(refused).toBe(403);
  // Someone who has left is named as such, whatever their role was.
  await ownerQuery("UPDATE profiles SET status = 'closed' WHERE id = $1", [own.founder]);
  await mentor.goto(`/sessions/${session}`);
  await expect(mentor.getByText("A former member, due 5 Feb 2027")).toBeVisible();
});

test("an admin adds a founder to a startup and removes one, and their open page closes", async ({ browser }) => {
  const [own, second] = [await ownStartup(360, "Acacia Test"), await ownStartup(370, "Banyan Test")];
  const founder = await signedIn(browser, own.founder);
  await founder.goto(`/startups/${own.startup}`);
  const admin = await signedIn(browser, person(1));
  await admin.goto(`/people/${own.founder}`);
  await admin.locator("#startupId").selectOption(second.startup);
  await admin.getByRole("button", { name: "Add to startup" }).click();
  await expect(admin.getByRole("link", { name: "Banyan Test" })).toBeVisible();
  await admin.getByRole("button", { name: "Remove: Acacia Test" }).click();
  await expect(admin.getByText("They stop seeing Acacia Test at once. What they wrote stays.")).toBeVisible();
  await checkPage(admin, "founder's startups", `${SHOTS}/founder-startups-1440.png`);
  await admin.getByRole("button", { name: "Yes, remove them: Acacia Test" }).click();
  await expect(admin.getByRole("link", { name: "Acacia Test" })).toHaveCount(0);
  await expect(founder.getByRole("heading", { name: "You cannot see this page" })).toBeVisible({ timeout: 15_000 });
  await founder.goto(`/startups/${second.startup}`);
  await expect(founder.getByRole("heading", { name: "Banyan Test" })).toBeVisible();
});

test("an invitation can be replaced and withdrawn, and never goes to someone who has an account", async ({ browser }) => {
  const admin = await signedIn(browser, person(1));
  const invite = async (email: string, role: string) => {
    await admin.locator("#invite-email").fill(email);
    await admin.locator("#invite-role").selectOption(role);
    await admin.getByRole("button", { name: "Send invitation" }).click();
  };
  await admin.goto("/people");
  await expect(admin.locator("#invite-role option")).toHaveText(["Mentor", "Portfolio manager", "Admin"]);
  await invite("sunita@aic.test.invalid", "mentor");
  await expect(admin.getByText("Someone already has an account with this email.", { exact: false })).toBeVisible();
  const left = await ownStartup(400, "Hazel Test");
  await ownerQuery("UPDATE profiles SET status = 'closed' WHERE id = $1", [left.mentor]);
  await invite(left.mentorEmail, "mentor");
  await expect(admin.getByText("This email belongs to a closed account", { exact: false })).toBeVisible();
  await invite("waiting@aic.test.invalid", "admin");
  const row = admin.getByRole("row", { name: /^waiting@aic.test.invalid/ });
  await expect(row).toContainText("Admin");
  const linkIn = () => /\/join\?token=\S+/.exec(latestEmailText("waiting@aic.test.invalid"))?.[0] ?? "";
  const first = linkIn();
  await invite("waiting@aic.test.invalid", "mentor");
  await expect(row).toContainText("Mentor", { timeout: 15_000 });
  await expect(row).toHaveCount(1);
  await checkPage(admin, "people with an invitation waiting", `${SHOTS}/invitations-1440.png`);
  const visitor = await (await browser.newContext({ baseURL: "http://127.0.0.1:3010" })).newPage();
  await visitor.goto(first);
  await expect(visitor.getByText("This invitation is not valid")).toBeVisible();
  const second = linkIn();
  await visitor.goto(second);
  // The notice is read before joining, so its parts must not run together.
  const notice = await visitor.locator("main p", { hasText: "Who sees it" }).innerText();
  expect(notice.split("\n\n").length).toBeGreaterThan(4);
  await admin.getByRole("button", { name: "Withdraw: waiting@aic.test.invalid" }).click();
  await expect(row).toHaveCount(0);
  await admin.getByRole("region", { name: "Recent changes" }).locator("summary").click();
  await expect(admin.getByRole("row", { name: /Withdrew: invitation/ })).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByText("This invitation is not valid")).toBeVisible();
});

test("emails follow the language switch, and a new code comes with one press", async ({ browser }) => {
  const own = await ownStartup(380, "Cypress Test");
  const founder = await signedIn(browser, own.founder);
  await founder.goto("/home");
  await founder.getByRole("button", { name: "हिन्दी" }).click();
  await expect(founder.locator("html")).toHaveAttribute("lang", "hi");
  const visitor = await (await browser.newContext({ baseURL: "http://127.0.0.1:3010" })).newPage();
  await visitor.context().addCookies([shownAround(own.founder)]);
  const email = "person380founder@aic.test.invalid";
  await visitor.goto("/sign-in");
  await visitor.locator("#signin-email").fill(email);
  await visitor.locator("#signin-email").press("Enter");
  await expect(visitor.locator("#signin-code")).toBeFocused();
  await expect.poll(() => readLocalInbox().some((message) => message.to === email)).toBe(true);
  const before = latestEmailText(email);
  expect(before).toMatch(/[\u0900-\u097F]/);
  await expect(visitor.getByText(`Open the inbox of ${email}, `, { exact: false })).toBeVisible();
  await visitor.getByRole("button", { name: "Send a new code" }).click();
  await expect.poll(() => latestEmailText(email)).not.toBe(before);
  await visitor.locator("#signin-code").fill(/\b(\d{6})\b/.exec(latestEmailText(email))?.[1] ?? "");
  await visitor.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(visitor).toHaveURL(/\/home$/);
});

test("signing out asks first when notes on the device were never sent", async ({ browser }) => {
  const own = await ownStartup(390, "Rowan Test");
  const session = await own.addSession("Soil visit", "-1 day");
  const mentor = await signedIn(browser, own.mentor, phone);
  await mentor.goto("/me");
  await mentor.evaluate(
    ([key]) => localStorage.setItem(key ?? "", JSON.stringify({ body: "Not sent yet", baseVersion: 0, lines: [], nothing: false, suggested: null, finish: null, inflight: null, conflict: null })),
    [`aic-note:${own.mentor}:${session}`]
  );
  await mentor.reload();
  await mentor.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(mentor.getByText("Signing out deletes notes on this device", { exact: false })).toBeVisible();
  await checkPage(mentor, "sign out with unsent notes", `${SHOTS}/sign-out-unsent-360.png`);
  await mentor.getByRole("button", { name: "Sign out and delete them" }).click();
  await expect(mentor).toHaveURL(/\/sign-in/);
  expect(await mentor.evaluate(() => localStorage.length)).toBe(0);
});

test("a link from an email opens its page after signing in, and never another site", async ({ browser }) => {
  const own = await ownStartup(410, "Teak Test");
  const session = await own.addSession("Drying tests", "3 days");
  // Every sign-in in these tests comes from one address, which may ask for 20 codes in a quarter of an hour.
  await ownerQuery("DELETE FROM auth_rate_limits");
  const fresh = async () => (await browser.newContext({ baseURL: "http://127.0.0.1:3010", ...phone })).newPage();

  const mentor = await fresh();
  await mentor.goto(`/sessions/${session}`);
  const waiting = `/sign-in?next=%2Fsessions%2F${session}`;
  await expect(mentor).toHaveURL(waiting);
  await mentor.getByRole("button", { name: "हिन्दी" }).click();
  await expect(mentor.locator("html")).toHaveAttribute("lang", "hi");
  await expect(mentor).toHaveURL(waiting);
  await requestCodeAndSignIn(mentor, own.mentorEmail);
  await expect(mentor).toHaveURL(`/sessions/${session}`);
  await expect(mentor.getByRole("heading", { name: "Drying tests" })).toBeVisible();

  // The second step keeps the way back too.
  const manager = await fresh();
  await manager.goto("/reports");
  await requestCodeAndSignIn(manager, "person410portfolio_manager@aic.test.invalid");
  await expect(manager).toHaveURL("/mfa?next=%2Freports");
  await manager.locator("#mfa-code").fill(computeTotpCode((await manager.locator("main code").textContent()) ?? ""));
  await manager.locator("#mfa-code").press("Enter");
  await manager.locator("#mfa-recovery-ack").check();
  await manager.getByRole("button", { name: "Confirm and continue" }).click();
  await expect(manager).toHaveURL("/reports");

  const lured = await fresh();
  await lured.goto("/sign-in?next=%2F%2Fevil.example.invalid%2Fsteal");
  await requestCodeAndSignIn(lured, own.mentorEmail);
  await expect(lured).toHaveURL(/^http:\/\/127\.0\.0\.1:3010\/home$/);
});

test("a second press while the next page loads adds nothing", async ({ browser }) => {
  const admin = await signedIn(browser, person(1), phone);
  await admin.goto("/startups/new");
  await admin.getByLabel("Startup name").fill("Pressed Twice");
  await admin.route(/\/startups\/[0-9a-f-]{36}/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  const button = admin.getByRole("button", { name: "Add a startup" });
  const saved = admin.waitForResponse((response) => response.url().endsWith("/api/startups"));
  await button.click();
  expect((await saved).ok()).toBe(true);
  await admin.waitForTimeout(300);
  await expect(button).toBeDisabled();
  await expect(admin.getByRole("heading", { name: "Pressed Twice" })).toBeVisible();
  expect(await ownerQuery("SELECT 1 FROM startups WHERE name = 'Pressed Twice'")).toHaveLength(1);
});

test("open actions let a colleague's words in, and the wrap-up keeps every one of them", async ({ browser }) => {
  const own = await ownStartup(420, "Neem Test");
  const id = await own.addSession("Press trial", "-2 hours");
  const mentor = await signedIn(browser, own.mentor, phone);
  await mentor.goto(`/sessions/${id}`);
  await mentor.getByRole("button", { name: "Add an action" }).click();
  await mentor.getByRole("textbox", { name: "Action 1" }).fill("Send the price list");
  const manager = await signedIn(browser, own.manager);
  await manager.goto("/today");
  const status = await manager.evaluate(
    async (url) =>
      (await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: "They pressed forty litres.", baseVersion: 0, finish: null, lines: [], nothing: false, suggested: null }),
      })).status,
    `/api/sessions/${id}/notes`
  );
  expect(status).toBe(200);
  await expect(mentor.getByLabel("Shared notes")).toHaveValue("They pressed forty litres.", { timeout: 10_000 });
  await expect(mentor.getByRole("heading", { name: "Someone else changed these notes" })).toHaveCount(0);
  await expect(mentor.getByRole("textbox", { name: "Action 1" })).toHaveValue("Send the price list");
  await mentor.getByRole("button", { name: "Add an action" }).click();
  await mentor.getByRole("textbox", { name: "Action 2" }).fill("Book the oil lab");

  await mentor.goto(`/sessions/${id}/wrap-up`);
  await mentor.getByRole("button", { name: "Yes, we met" }).click();
  await mentor.getByRole("button", { name: "Next" }).click();
  await expect(mentor.getByText("Book the oil lab")).toBeVisible();
  await mentor.getByRole("button", { name: "Finish and share" }).click();
  await expect(mentor.locator("#wrap-owner-error")).toBeVisible();
  await expect(mentor.locator("main [aria-pressed]").first()).toBeFocused();
  await checkPage(mentor, "wrap-up with something missing", `${SHOTS}/wrap-up-missing-360.png`);
  await mentor.getByRole("button", { name: "Test Founder" }).click();
  await mentor.getByLabel("Due date").fill("2027-02-01");
  await mentor.getByRole("button", { name: "Finish and share" }).click();
  await expect(mentor.getByText("One action is not finished.", { exact: false })).toBeVisible();
  await mentor.getByRole("link", { name: "Change these on the session page" }).click();
  await mentor.getByRole("group", { name: "Action 2" }).getByLabel("Who is doing it").selectOption({ label: "Test Founder" });
  await mentor.getByRole("group", { name: "Action 2" }).getByLabel("Due date").fill("2027-02-02");
  await mentor.getByRole("button", { name: "Finish and share" }).click();
  await expect(mentor.getByText("Notes shared.", { exact: false })).toBeVisible();
  expect(await ownerQuery("SELECT action FROM next_actions WHERE session_id = $1 ORDER BY due_on", [id])).toEqual([
    { action: "Send the price list" }, { action: "Book the oil lab" },
  ]);
});

test("pressing Speak twice opens the microphone once, and Done closes it", async ({ browser }) => {
  const own = await ownStartup(430, "Palash Test");
  const id = await own.addSession("Dye trial", "-1 hour");
  await ownerQuery("INSERT INTO consents (person_id, purpose, notice_version, choice) VALUES ($1, 'speech_to_text', '1.0-draft', 'granted')", [own.mentor]);
  const mentor = await signedIn(browser, own.mentor, phone);
  await mentor.addInitScript(() => {
    const streams: MediaStream[] = [];
    Object.assign(window, { streams });
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (wanted) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      const stream = await open(wanted);
      streams.push(stream);
      return stream;
    };
  });
  await mentor.goto(`/sessions/${id}`);
  const speak = mentor.getByRole("button", { name: "Speak" });
  await speak.click();
  await expect(speak).toBeDisabled();
  await speak.dispatchEvent("click");
  await mentor.getByRole("button", { name: "Done" }).click();
  await expect(mentor.getByLabel("Shared notes")).not.toHaveValue("");
  const tracks = await mentor.evaluate(() => (window as unknown as { streams: MediaStream[] }).streams.map((stream) => stream.getTracks().map((track) => track.readyState)));
  expect(tracks).toEqual([["ended"]]);
});

test("going back shows what was done, and notes that can no longer be sent can be read and removed", async ({ browser }) => {
  const own = await ownStartup(440, "Sal Test");
  const [past, cancelled] = [await own.addSession("Resin trial", "-1 day"), await own.addSession("Bark survey", "2 days")];
  await ownerQuery("INSERT INTO next_actions (session_id, action, owner_id, due_on) VALUES ($1, 'Weigh the resin', $2, CURRENT_DATE + 3)", [past, own.founder]);
  const founder = await signedIn(browser, own.founder, phone);
  await founder.goto("/home");
  await founder.getByRole("button", { name: "Mark done: Weigh the resin" }).click();
  await expect(founder.getByRole("button", { name: "Undo: Weigh the resin" })).toBeVisible();
  await founder.getByRole("link", { name: "Resin trial" }).click();
  await expect(founder.getByRole("heading", { name: "Resin trial" })).toBeVisible();
  await founder.goBack();
  await expect(founder.getByText("You have nothing to do right now.")).toBeVisible();

  await ownerQuery("UPDATE sessions SET status = 'cancelled', cancel_reason = 'Rain' WHERE id = $1", [cancelled]);
  const mentor = await signedIn(browser, own.mentor, phone);
  await mentor.goto("/home");
  await mentor.evaluate(
    ([key]) => localStorage.setItem(key ?? "", JSON.stringify({ body: "Written on the train", baseVersion: 0, lines: [], nothing: false, suggested: null, finish: null, inflight: null, conflict: null })),
    [`aic-note:${own.mentor}:${cancelled}`]
  );
  for (const page of [`/sessions/${cancelled}`, "/home"]) {
    await mentor.goto(page);
    await mentor.getByText("Read them here").click();
    await expect(mentor.getByText("Written on the train")).toBeVisible();
  }
  await checkPage(mentor, "notes left on the device", `${SHOTS}/notes-left-360.png`);
  await mentor.getByRole("button", { name: "Remove them from this device" }).click();
  await expect(mentor.getByText("Notes on this device have not been sent yet.", { exact: false })).toHaveCount(0);
});

test("a form left open changes only what was typed in it", async ({ browser }) => {
  const own = await ownStartup(450, "Arjun Test");
  const manager = await signedIn(browser, own.manager, phone);
  await manager.goto(`/startups/${own.startup}/edit`);
  await manager.getByLabel("Synopsis").fill("Bark dyes for weavers.");
  await ownerQuery("UPDATE startups SET stage = 'acceleration' WHERE id = $1", [own.startup]);
  await manager.getByRole("button", { name: "Save changes" }).click();
  await expect(manager.getByRole("heading", { name: "Arjun Test", level: 1 })).toBeVisible();
  expect(await ownerQuery("SELECT stage, synopsis FROM startups WHERE id = $1", [own.startup])).toEqual([
    { stage: "acceleration", synopsis: "Bark dyes for weavers." },
  ]);
});

test("a specialist keeps the need in sight, and a declined request keeps its reason", async ({ browser }) => {
  const own = await ownStartup(460, "Bamboo Test");
  const [helping, declined] = [crypto.randomUUID(), crypto.randomUUID()];
  await ownerQuery("UPDATE mentor_assignments SET status = 'ended' WHERE startup_id = $1", [own.startup]);
  await ownerQuery(
    `INSERT INTO specialist_requests (id, startup_id, need, requested_by, proposed_mentor_id, status, decline_reason) VALUES
       ($1, $3, 'Fire safety papers', $4, $5, 'approved', NULL), ($2, $3, 'A second loom', $4, NULL, 'declined', 'No budget this quarter')`,
    [helping, declined, own.startup, own.founder, own.mentor]
  );
  await ownerQuery(
    `INSERT INTO mentor_assignments (startup_id, mentor_id, kind, starts_on, ends_on, status, specialist_request_id)
     VALUES ($1, $2, 'specialist', CURRENT_DATE, '2027-06-30', 'active', $3)`,
    [own.startup, own.mentor, helping]
  );
  const mentor = await signedIn(browser, own.mentor, phone);
  await mentor.goto("/home");
  await expect(mentor.getByText("Fire safety papers")).toBeVisible();
  await expect(mentor.getByText("Until 30 Jun 2027", { exact: false })).toBeVisible();
  await checkPage(mentor, "specialist home", `${SHOTS}/home-specialist-360.png`);
  const manager = await signedIn(browser, own.manager);
  await manager.goto("/sessions");
  await expect(manager.getByText("No budget this quarter", { exact: false })).toBeVisible();
});
