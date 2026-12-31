import crypto from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { en } from "@/i18n/en";
import { hi } from "@/i18n/hi";
import { guideCookie } from "@/lib/guide";
import AxeBuilder from "@axe-core/playwright";
import { checkPage, closePages, collectConsoleErrors, openAs, ownerQuery } from "./helpers";

test.afterEach(closePages);

const SHOTS = "docs/screenshots/look";
const person = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const desktop = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 360, height: 800 } };

/** The open menu has no page beside it, so the usual check of a page does not fit. */
async function checkOpen(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((one) => one.id)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
}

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

const PROGRESS = "Progress of each startup";

test("a manager deals with what comes next from the buttons in each row", async ({ browser }) => {
  const own = await ownStartup(500, "Millet Test");
  const { page } = await openAs(browser, own.manager, desktop);
  const errors = collectConsoleErrors(page);
  await page.goto("/journeys");
  await expect(page.getByRole("heading", { level: 1, name: PROGRESS })).toBeVisible();
  const steps = page.getByRole("region", { name: "3. What to do next" });
  const row = (words: string) => steps.getByRole("listitem").filter({ hasText: words });
  await expect(row("Tank survey")).toContainText("Late");
  // Every line starts straight and ends in a curve, and the one to the late session is marked.
  const lines = page.locator("svg[class*=lines] path");
  await expect(lines.first()).toHaveAttribute("d", /^M[\d. ]+H[\d.]+C/);
  const paths = await lines.evaluateAll((all) => all.map((line) => line.getAttribute("d") ?? ""));
  expect(paths.length).toBeGreaterThan(1);
  expect(paths.filter((path) => !/^M[\d. ]+H[\d.]+C[\d. ]+$/.test(path))).toEqual([]);
  await expect(page.locator("svg[class*=lines] path[class*=late]")).toHaveCount(1);
  await checkPage(page, "progress", `${SHOTS}/progress-en-1440.png`);

  await page.getByRole("button", { name: "Send a reminder: Tank survey" }).click();
  await expect(page.getByText("Test Mentor has been reminded.")).toBeFocused();
  expect(await ownerQuery("SELECT 1 FROM reminders WHERE session_id = $1", [own.late])).toHaveLength(1);

  await page.getByRole("button", { name: "Mark done: Order two filters" }).click();
  await expect(row("Order two filters")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(row("Order two filters")).toBeVisible();
  expect(await ownerQuery("SELECT done_at FROM next_actions WHERE id = $1", [own.action])).toEqual([{ done_at: null }]);

  await page.getByRole("button", { name: "They did not meet: Tank survey" }).click();
  await expect(page.getByText("Marked as missed.")).toBeVisible();
  await expect(row("Tank survey")).toHaveCount(0);

  // An email that did not go out must not look like one that did.
  await page.route("**/api/actions/*", (route) => route.fulfill({ json: { notice: "Saved, but the email did not go out." } }));
  await page.getByRole("button", { name: "Mark done: Order two filters" }).click();
  await expect(page.getByText("Saved, but the email did not go out.")).toBeFocused();

  await page.getByRole("link", { name: "Schedule a session: No session planned with Test Mentor" }).click();
  await expect(page).toHaveURL(new RegExp(`/sessions/new\\?startup=${own.startup}&with=`));
  expect(errors).toEqual([]);
});

test("pressing a startup shows who helps it and what comes next", async ({ browser }) => {
  const { page } = await openAs(browser, person(1), desktop);
  await page.goto("/journeys");
  const deccan = page.getByRole("button", { name: /^Deccan Folklore Studio/ });
  await deccan.click();
  await expect(deccan).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: "2. Who helps Deccan Folklore Studio" })).toContainText("Vikram Mehta");
  await expect(page.getByRole("region", { name: "3. What to do next for Deccan Folklore Studio" })).toContainText("Release calendar review");
});

test("a founder's page keeps back the mentor AIC has only asked, and other startups", async ({ browser }) => {
  const own = await ownStartup(510, "Sorghum Test");
  const request = crypto.randomUUID();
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
    await expect(page.getByRole("button", { name: /^Send a reminder/ })).toHaveCount(0);
    await checkPage(page, `founder progress ${theme}`, `${SHOTS}/progress-founder-${theme}-${view.viewport.width}.png`);
  }
});

test("dark colours stay readable on every kind of page, and stay chosen", async ({ browser }) => {
  const { page } = await openAs(browser, person(1), desktop);
  await page.goto("/me");
  await page.getByRole("button", { name: "Dark colours" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  for (const url of ["/journeys", "/today", "/startups", "/startups/30000000-0000-4000-8000-000000000001", "/sessions/new", "/people", "/reports", "/requests/40000000-0000-4000-8000-000000000003"]) {
    await page.goto(url);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await checkPage(page, `dark ${url}`, `${SHOTS}/dark${url.replaceAll("/", "-").slice(0, 20)}-1440.png`);
  }
  await page.goto("/me");
  await page.getByRole("button", { name: "Light colours" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("the frame stays while pages change, says how much waits, and its buttons work", async ({ browser }) => {
  const own = await ownStartup(520, "Barley Test");
  const { page } = await openAs(browser, own.manager, desktop);
  await page.goto("/startups");
  await page.locator("header").evaluate((header) => header.setAttribute("data-same", "yes"));
  const bar = page.getByRole("navigation", { name: "Quick actions" });
  await bar.getByRole("link", { name: "Waiting for you 1" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("region", { name: "Waiting for you" })).toContainText("Tank survey");
  await expect(page.locator("header")).toHaveAttribute("data-same", "yes");
  await expect(page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Today" })).toHaveAttribute("aria-current", "page");

  // One way to schedule on each page. The one on a startup's page brings the startup along.
  const schedule = page.locator("main").getByRole("link", { name: "Schedule a session" });
  await page.goto("/sessions");
  await expect(page.getByRole("heading", { level: 1, name: "Sessions" })).toBeVisible();
  await expect(schedule).toHaveCount(1);
  await expect(schedule).toHaveAttribute("href", "/sessions/new");

  // A page of one record leads back to its list.
  await page.goto(`/startups/${own.startup}`);
  await expect(page.getByRole("heading", { level: 1, name: "Barley Test" })).toBeVisible();
  await expect(schedule).toHaveCount(1);
  await expect(schedule).toHaveAttribute("href", `/sessions/new?startup=${own.startup}`);
  await page.locator("main").getByRole("link", { name: "Startups", exact: true }).click();
  await expect(page).toHaveURL(/\/startups$/);

  // A report that leaves the app is written down, whichever button did it.
  const printed = async (on: typeof page) => {
    await on.evaluate(() => {
      window.print = () => document.body.setAttribute("data-printed", "yes");
    });
    await on.getByRole("button", { name: /^Print/ }).click();
    await expect(on.locator("body")).toHaveAttribute("data-printed", "yes");
  };
  await page.goto("/reports");
  await printed(page);
  expect(await ownerQuery("SELECT 1 FROM audit_log WHERE actor_id = $1 AND action = 'report_exported'", [own.manager])).toHaveLength(1);

  // Nobody needs a form on paper, nor a page that says no. That one has the frame around it, and only once.
  for (const url of ["/sessions/new", `/startups/${own.startup}/edit`, "/people"]) {
    await page.goto(url);
    await expect(page.locator("main h1")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Print/ })).toHaveCount(0);
    await expect(page.locator("header")).toHaveCount(1);
  }

  // A founder prints their own list without being asked for a right only AIC has.
  const founder = (await openAs(browser, own.founder, desktop)).page;
  await founder.goto("/journeys");
  await founder.getByRole("link", { name: /^Held \d/ }).click();
  await expect(founder.getByRole("heading", { level: 1 })).toContainText("Held");
  await printed(founder);
});

for (const [view, lang] of [[desktop, "en"], [phone, "hi"]] as const) {
  test(`a first visit is shown around, part by part, at ${view.viewport.width} in ${lang}`, async ({ browser }) => {
    const { page, context } = await openAs(browser, person(1), view, lang);
    await context.clearCookies({ name: guideCookie(person(1)) });
    const errors = collectConsoleErrors(page);
    await page.goto("/today");
    const card = page.getByRole("dialog");
    await expect(card).toBeVisible();
    const heard: string[] = [];
    for (let step = 0; step < 20; step += 1) {
      heard.push(await card.getByRole("heading").innerText());
      expect((await card.locator("#guide-text").innerText()).length).toBeGreaterThan(10);
      if (step === 5) await checkPage(page, `walkthrough ${lang}`, `${SHOTS}/walkthrough-${lang}-${view.viewport.width}.png`);
      const next = card.getByRole("button").first();
      await expect(next).toBeInViewport();
      // The card never lies over the beginning of what it talks about.
      if (step > 0) {
        const [part, words] = await Promise.all(["_frame", "_card"].map((box) => card.locator(`[class*=${box}]`).boundingBox()));
        expect((part?.y ?? 999) + Math.min(part?.height ?? 0, 90), heard.at(-1)).toBeLessThanOrEqual((words?.y ?? 0) + 1);
      }
      const isLast = (await next.innerText()) === (lang === "en" ? "Finish" : "समाप्त करें");
      await next.click();
      if (isLast) break;
    }
    await expect(card).toHaveCount(0);
    await expect(page.locator("main h1")).toBeFocused();
    // The top of the frame, the quick actions, every panel of the page and the end, and nothing in the other language. On a phone
    // the menu button stands for the menu and the account.
    const panels = await page.locator("main section h2").allInnerTexts();
    const { brand, frame, guide } = lang === "en" ? en : hi;
    const top = view === phone ? [brand.languageSwitch, frame.menu] : [brand.menuLabel, brand.languageSwitch, "Ananya Deshmukh"];
    expect(heard).toEqual([guide.welcome, ...top, frame.sideBar, ...panels, guide.finish]);
    if (lang === "hi") expect(heard.filter((title) => !/\p{Script=Devanagari}/u.test(title) && !title.startsWith("Ananya"))).toEqual([]);
    await page.reload();
    await expect(page.locator("main h1")).toBeVisible();
    await page.waitForTimeout(700);
    await expect(card).toHaveCount(0);

    // Going back while another page is being explained ends that, and it starts afresh when they return.
    if (view === phone) await page.locator("#menu-button").click();
    await page.getByRole("navigation").first().getByRole("link", { name: lang === "en" ? "Startups" : "स्टार्टअप" }).click();
    await expect(card).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/today$/);
    await expect(card).toHaveCount(0);
    await page.goForward();
    await expect(card.getByRole("heading")).toHaveText(lang === "en" ? "Startups you can see" : /स्टार्टअप/);

    // Stopping is for every page. The button brings it back.
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await page.goto("/people");
    await expect(page.locator("main h1")).toBeVisible();
    await page.waitForTimeout(700);
    await expect(card).toHaveCount(0);
    if (view === phone) await page.locator("#menu-button").click();
    await page.getByRole("button", { name: lang === "en" ? "Show me around" : "मुझे सब दिखाएं" }).click();
    // From the open menu too, it goes round the page and not only round the menu.
    const parts = await page.locator("main section h2").count();
    await expect(card.locator("#guide-step")).toContainText(String(parts + (view === phone ? 5 : 6)));
    // Written down with the press itself: on a busy computer the browser tells of the closing too late for someone who moves on.
    const stop = card.getByRole("button", { name: lang === "en" ? "Stop the tour" : "दिखाना बंद करें" });
    await context.clearCookies({ name: guideCookie(person(1)) });
    expect(await stop.evaluate((button: HTMLElement) => (button.click(), document.cookie))).toContain(`${guideCookie(person(1))}=off`);
    await expect(card).toHaveCount(0);

    // The next person at the same computer is new here, and sees it from the beginning.
    const next = await openAs(browser, person(2), view, lang);
    await context.addCookies((await next.context.cookies()).filter((cookie) => cookie.name.endsWith("aic_session")));
    await page.goto("/today");
    await expect(card.getByRole("heading")).toHaveText(lang === "en" ? "Welcome" : "स्वागत है");
    expect(errors).toEqual([]);
  });
}

test("on a phone the menu opens in place of the page, and every page stays within reach", async ({ browser }) => {
  const { page } = await openAs(browser, person(1), phone);
  await page.goto("/today");
  const menu = page.getByRole("button", { name: /^Menu/ });
  const links = page.getByRole("navigation", { name: "Main menu" }).getByRole("link");
  await expect(links.first()).toBeHidden();
  await menu.click();
  await expect(links).toHaveText(["Today", "Progress", "Startups", "Mentors", "Sessions", "People", "Reports", "Me", /^Waiting for you\d*$/, "Schedule a session", "Invite someone"]);
  await expect(page.locator("main h1")).toBeHidden();
  await expect(links.first()).toBeFocused();
  await checkOpen(page);
  await page.keyboard.press("Escape");
  await expect(page.locator("main h1")).toBeVisible();
  await expect(menu).toBeFocused();
  // A word that leads to this same page gives the page back.
  await menu.click();
  await links.getByText("Today", { exact: true }).click();
  await expect(page.locator("main h1")).toBeVisible();
  await menu.click();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("main h1")).toBeVisible();
  await page.emulateMedia({ media: null });
  await links.getByText("Me", { exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your account" })).toBeVisible();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  // Five words fit, so a founder needs no button.
  const founder = (await openAs(browser, person(21), phone)).page;
  await founder.goto("/home");
  await expect(founder.getByRole("button", { name: /^Menu/ })).toBeHidden();
  await expect(founder.getByRole("navigation", { name: "Main menu" }).getByRole("link")).toHaveText(["Home", "Progress", "Sessions", "Help", "Me"]);
});

test("on a phone every quick action is on the page or in the menu", async ({ browser }) => {
  for (const [id, n] of [[person(1), 3], [person(2), 2], [person(11), 2], [person(21), 2]] as const) {
    const { page } = await openAs(browser, id, phone);
    await page.goto("/journeys");
    await expect(page.getByRole("heading", { level: 1, name: PROGRESS })).toBeVisible();
    const actions = page.locator(".quick a");
    const addresses = (links: typeof actions) => links.evaluateAll((all) => all.map((link) => link.getAttribute("href")));
    const all = await addresses(actions);
    expect(all).toHaveLength(n);
    const inSight = await addresses(actions.filter({ visible: true }));
    expect(inSight).toHaveLength(1);
    const menu = page.getByRole("button", { name: /^Menu/ });
    if (await menu.isVisible()) await menu.click();
    const inMenu = await addresses(page.getByRole("navigation", { name: "Main menu" }).getByRole("link").filter({ visible: true }));
    expect(all.filter((address) => ![...inSight, ...inMenu].includes(address))).toEqual([]);
  }
});

test("the progress page prints the chosen startup and no loose lines", async ({ browser }) => {
  const { page } = await openAs(browser, person(1), desktop);
  await page.goto("/journeys");
  await expect(page.locator("svg[class*=lines] path").first()).toBeAttached();
  const chosen = page.locator("button[aria-pressed=true] strong");
  const name = await chosen.innerText();
  expect(name.length).toBeGreaterThan(3);
  await page.emulateMedia({ media: "print" });
  await page.setViewportSize({ width: 687, height: 1000 });
  await expect(page.locator("button[aria-pressed=true]")).toBeVisible();
  await expect(page.locator("button[aria-pressed=false]").first()).toBeHidden();
  await expect(page.locator("svg[class*=lines]")).toBeHidden();
  await expect(chosen).toBeVisible();
  await expect(chosen).toHaveText(name);
});
