import crypto from "node:crypto";
import { expect, test } from "@playwright/test";
import { checkPage, closePages, collectConsoleErrors, openAs, ownerQuery } from "./helpers";

test.afterEach(closePages);

const SHOTS = "docs/screenshots/look";
const person = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const desktop = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 360, height: 800 } };

/** A manager with one startup of their own, a mentor and a founder, so no other test changes what they see. */
async function ownStartup(n: number, name: string) {
  const [manager, mentor, founder] = [person(n), person(n + 1), person(n + 2)];
  const [startup, assignment] = [crypto.randomUUID(), crypto.randomUUID()];
  await ownerQuery(
    `INSERT INTO profiles (id, full_name, role, status, adult_confirmed_at) VALUES
       ($1, 'Test Manager', 'portfolio_manager', 'active', now()), ($2, 'Test Mentor', 'mentor', 'active', now()), ($3, 'Test Founder', 'founder', 'active', now())`,
    [manager, mentor, founder]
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
  const [late, held] = [crypto.randomUUID(), crypto.randomUUID()];
  await ownerQuery(
    `INSERT INTO sessions (id, assignment_id, title, starts_at, duration_minutes, mode, place_or_link, scheduled_by, status) VALUES
       ($1, $3, 'Tank survey', now() - INTERVAL '4 days', 30, 'in person', 'AIC Room 1', $4, 'planned'),
       ($2, $3, 'Pump review', now() - INTERVAL '1 day', 30, 'in person', 'AIC Room 1', $4, 'held')`,
    [late, held, assignment, manager]
  );
  const [action] = await ownerQuery<{ id: string }>(
    `INSERT INTO next_actions (session_id, action, owner_id, due_on) VALUES ($1, 'Order two filters', $2, CURRENT_DATE + 3) RETURNING id`,
    [held, founder]
  );
  return { manager, mentor, founder, startup, late, action: action?.id };
}

test("a manager gives tasks to rows by clicking, by dragging and from a row's own menu", async ({ browser }) => {
  const own = await ownStartup(500, "Millet Test");
  const { page } = await openAs(browser, own.manager, desktop);
  const errors = collectConsoleErrors(page);
  await page.goto("/journeys");
  const row = (words: string) => page.getByRole("region", { name: "Next steps" }).getByRole("listitem").filter({ hasText: words });
  await checkPage(page, "board", `${SHOTS}/board-en-1440.png`);

  const remind = page.getByRole("button", { name: "Send a reminder", exact: true });
  await remind.click();
  await expect(remind).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Now choose a row. This fits 1.")).toBeVisible();
  await page.getByRole("button", { name: "Send a reminder: Tank survey" }).hover();
  await expect(page.locator("svg[class*=wire] path")).toHaveAttribute("d", /^M/);
  await checkPage(page, "board with a task picked", `${SHOTS}/board-task-1440.png`);
  await page.keyboard.press("Escape");
  await expect(remind).toHaveAttribute("aria-pressed", "false");
  await remind.click();
  await page.getByRole("button", { name: "Send a reminder: Tank survey" }).click();
  await expect(page.getByText("Test Mentor has been reminded.")).toBeFocused();
  expect(await ownerQuery("SELECT 1 FROM reminders WHERE session_id = $1", [own.late])).toHaveLength(1);

  await page.getByRole("button", { name: "Mark done", exact: true }).dragTo(row("Order two filters"));
  await expect(page.getByText("Done", { exact: true })).toBeVisible();
  await expect(row("Order two filters")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(row("Order two filters")).toBeVisible();
  expect(await ownerQuery("SELECT done_at FROM next_actions WHERE id = $1", [own.action])).toEqual([{ done_at: null }]);

  await page.getByRole("button", { name: "What you can do: Tank survey" }).click();
  await checkPage(page, "row menu", `${SHOTS}/board-menu-1440.png`);
  await page.getByRole("button", { name: "They did not meet", exact: true }).first().click();
  await expect(page.getByText("Marked as missed.")).toBeVisible();
  await expect(row("Tank survey")).toHaveCount(0);

  // The buttons on a startup's card, by mouse: its own link lies over the whole card.
  await page.getByRole("button", { name: "Schedule a session", exact: true }).click();
  await page.getByRole("link", { name: "Schedule a session: Millet Test" }).click();
  await expect(page).toHaveURL(`/sessions/new?startup=${own.startup}`);
  await page.goBack();
  const board = (await openAs(browser, own.manager, { ...phone, isMobile: true, hasTouch: true })).page;
  await board.goto("/journeys");
  await board.getByRole("button", { name: "Schedule a session", exact: true }).tap();
  await expect(board.getByRole("link", { name: "Schedule a session: Millet Test" })).toBeInViewport();

  await page.getByRole("button", { name: "Schedule a session", exact: true }).click();
  await page.getByRole("link", { name: "Schedule a session: Test Mentor" }).click();
  await expect(page.getByLabel("Startup and mentor")).not.toHaveValue("");
  expect(errors).toEqual([]);
});

test("work that is folded away can be found, by unfolding it and by its person, and bad news about an email is passed on", async ({ browser }) => {
  const own = await ownStartup(530, "Ragi Test");
  const helper = person(533);
  await ownerQuery(`INSERT INTO profiles (id, full_name, role, status, adult_confirmed_at) VALUES ($1, 'Zed Helper', 'founder', 'active', now())`, [helper]);
  await ownerQuery(`INSERT INTO startup_members (startup_id, founder_id) VALUES ($1, $2)`, [own.startup, helper]);
  await ownerQuery(`INSERT INTO next_actions (session_id, action, owner_id, due_on) SELECT session_id, 'Paint the shed', $2, CURRENT_DATE + 20 FROM next_actions WHERE id = $1`, [own.action, helper]);
  const { page } = await openAs(browser, own.manager, desktop);
  await page.goto("/journeys");
  const startups = page.getByRole("region", { name: /^Startups/ }).getByRole("listitem");
  const hidden = page.getByRole("link", { name: "Paint the shed" });
  await expect(startups).toHaveCount(1);
  await expect(hidden).toHaveCount(0);
  await page.getByRole("button", { name: "Zed Helper, 1 to do" }).click();
  await expect(startups).toHaveCount(1);
  await page.getByRole("button", { name: "2 more" }).click();
  await expect(hidden).toBeVisible();
  await expect(page.locator("a:focus")).toHaveCount(1);
  await page.getByRole("button", { name: "What you can do: Paint the shed" }).click();
  await page.getByRole("listitem").filter({ hasText: "Paint the shed" }).getByRole("button", { name: "Mark done", exact: true }).click();
  // That was all Zed had to do. The board goes back to everyone instead of standing empty.
  await expect(page.getByRole("button", { name: /^Zed Helper/ })).toHaveCount(0);
  await expect(startups).toHaveCount(1);

  await page.route("**/nudge", (route) => route.fulfill({ json: { message: "ok", notice: "Saved, but the email did not go out." } }));
  await page.getByRole("button", { name: "What you can do: Tank survey" }).click();
  await page.getByRole("listitem").filter({ hasText: "Tank survey" }).getByRole("button", { name: "Send a reminder", exact: true }).click();
  await expect(page.getByText("Saved, but the email did not go out.")).toBeFocused();
});

test("the board shows one person's startups, and the next ones", async ({ browser }) => {
  const { page } = await openAs(browser, person(1), desktop);
  await page.goto("/journeys");
  const startups = page.getByRole("region", { name: /^Startups/ }).getByRole("listitem");
  await expect(startups).toHaveCount(2);
  const first = await startups.first().innerText();
  await page.getByRole("button", { name: "Startups after these" }).click();
  await expect(startups.first()).not.toHaveText(first);
  const someone = page.getByRole("group", { name: "Show one person's startups" }).getByRole("button").first();
  await someone.click();
  await expect(someone).toHaveAttribute("aria-pressed", "true");
  await expect(startups.first()).toBeVisible();
  const name = (await someone.locator("span").last().innerText()).split(",")[0] ?? "";
  await expect(page.locator("[class*=columns]")).toContainText(name);
});

test("a founder's board keeps back the mentor AIC has only asked, and another founder's work", async ({ browser }) => {
  const own = await ownStartup(510, "Sorghum Test");
  const [request] = [crypto.randomUUID()];
  await ownerQuery(
    `INSERT INTO specialist_requests (id, startup_id, need, requested_by, proposed_mentor_id, status) VALUES ($1, $2, 'Seed law papers', $3, $4, 'approved')`,
    [request, own.startup, own.founder, person(13)]
  );
  await ownerQuery(
    `INSERT INTO mentor_assignments (startup_id, mentor_id, kind, starts_on, ends_on, status, invited_at, specialist_request_id)
     VALUES ($1, $2, 'specialist', CURRENT_DATE, CURRENT_DATE + 31, 'invited', now(), $3)`,
    [own.startup, person(13), request]
  );
  for (const [view, theme] of [[desktop, "light"], [phone, "dark"]] as const) {
    const { page, context } = await openAs(browser, own.founder, view);
    await context.addCookies([{ name: "aic_theme", value: theme, url: "http://127.0.0.1:3010" }]);
    await page.goto("/journeys");
    await expect(page.getByText("Seed law papers")).toBeVisible();
    expect(await page.content()).not.toMatch(/Meera|Kaveri|Narmada/);
    await expect(page.getByRole("button", { name: "Send a reminder" })).toHaveCount(0);
    await checkPage(page, `founder board ${theme}`, `${SHOTS}/board-founder-${theme}-${view.viewport.width}.png`);
  }
});

test("dark colours stay readable on every kind of page, and stay chosen", async ({ browser }) => {
  const { page } = await openAs(browser, person(1), desktop);
  await page.goto("/journeys");
  await page.getByRole("button", { name: "Dark colours" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  for (const url of ["/journeys", "/today", "/startups", "/startups/30000000-0000-4000-8000-000000000001", "/sessions/new", "/people", "/reports", "/requests/40000000-0000-4000-8000-000000000003"]) {
    await page.goto(url);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await checkPage(page, `dark ${url}`, `${SHOTS}/dark${url.replaceAll("/", "-").slice(0, 20)}-1440.png`);
  }
  await page.getByRole("button", { name: "Light colours" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("the frame stays while pages change, tells what waits, and its buttons work", async ({ browser }) => {
  const own = await ownStartup(520, "Barley Test");
  const { page, context } = await openAs(browser, own.manager, desktop);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/today");
  await page.locator("header").evaluate((header) => header.setAttribute("data-same", "yes"));
  await expect(page.getByRole("link", { name: "Waiting for you: 1" })).toBeVisible();
  await page.getByRole("link", { name: "Needs an update: 1" }).click();
  await expect(page).toHaveURL(/\/today#decisions-heading$/);
  await expect(page.getByRole("region", { name: "Waiting for you" })).toContainText("Tank survey");

  const menu = page.getByRole("navigation", { name: "Primary" });
  await menu.getByRole("link", { name: "Startups" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Startups" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Startups" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("header")).toHaveAttribute("data-same", "yes");

  const buttons = page.getByRole("navigation", { name: "Quick buttons" });
  await buttons.getByRole("button", { name: "Copy a link to this page" }).click();
  await expect(page.getByText("Link copied.", { exact: false })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/startups$/);

  await page.getByRole("button", { name: "Star Barley Test" }).click();
  await buttons.getByRole("link", { name: "Starred startups" }).click();
  await expect(page).toHaveURL(/starred=1/);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "Star Barley Test" }).click();
  await expect(page.getByRole("heading", { name: "No startup matches" })).toBeVisible();

  await page.getByRole("link", { name: "Search startups" }).click();
  await expect(page.getByLabel("Search by name")).toBeFocused();
  await expect(page).toHaveURL(/#startup-search$/);
  await buttons.getByRole("button", { name: "Go back" }).click();
  await expect(page).toHaveURL(/starred=1/);

  // A report that leaves the app is written down, whichever button did it.
  await page.goto("/reports");
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute("data-printed", "yes");
  });
  await buttons.getByRole("button", { name: "Print or save this page" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", "yes");
  expect(await ownerQuery("SELECT 1 FROM audit_log WHERE actor_id = $1 AND action = 'report_exported'", [own.manager])).toHaveLength(1);

  // A founder prints their own list without being asked for a right only AIC has.
  const founder = (await openAs(browser, own.founder, desktop)).page;
  await founder.goto("/journeys");
  await founder.getByRole("link", { name: /^Held, / }).click();
  await expect(founder.getByRole("heading", { level: 1 })).toContainText("Held");
  await founder.evaluate(() => {
    window.print = () => document.body.setAttribute("data-printed", "yes");
  });
  await founder.getByRole("button", { name: "Print or save this page" }).click();
  await expect(founder.locator("body")).toHaveAttribute("data-printed", "yes");
});
