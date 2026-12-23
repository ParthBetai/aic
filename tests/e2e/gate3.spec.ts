import crypto from "node:crypto";
import { expect, test } from "@playwright/test";
import { checkPage, latestEmailText, openAs, ownerQuery } from "./helpers";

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
    await expect(page.getByText("Nothing is waiting for you.")).toBeVisible();
    await expect(page.getByRole("link", { name: "The next session is Filter pricing", exact: false })).toBeVisible();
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
  await expect(mentor.getByRole("heading", { level: 2 }).first()).toHaveText("To wrap up");
  await checkPage(mentor, "mentor home", `${SHOTS}/home-mentor-owes-360.png`);
  await mentor.getByRole("link", { name: "Wrap up: Kiln trial" }).click();
  await mentor.getByRole("button", { name: "No, they didn't come" }).click();
  await expect(mentor.getByText("The session is marked as missed.", { exact: false })).toBeVisible();
  await mentor.goto("/home");
  await expect(mentor.getByText("Every session is wrapped up.")).toBeVisible();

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
