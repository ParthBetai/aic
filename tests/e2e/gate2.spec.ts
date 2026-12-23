import crypto from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { istClock, istDay } from "@/lib/format";
import { checkPage, collectConsoleErrors, latestEmailText, openAs, ownerQuery, pressOn, tabTo } from "./helpers";

const SHOTS = "docs/screenshots/gate2";
const person = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = person(1);
const PM1 = person(2);
const PM2 = person(3);
const SUNITA = person(11);
const VIKRAM = person(12);
const MEERA = person(13);
const FARHAN = person(21);
const AARTI = person(24);
const KAVERI = "30000000-0000-4000-8000-000000000001";
const DECCAN = "30000000-0000-4000-8000-000000000003";
const SATPURA_ASSIGNMENT = "50000000-0000-4000-8000-000000000004";
const MALWA = "30000000-0000-4000-8000-000000000005";
const MALWA_ASSIGNMENT = "50000000-0000-4000-8000-000000000005";
const HELD = "60000000-0000-4000-8000-000000000001";
const AUDIO_FEEDBACK = "60000000-0000-4000-8000-000000000004";
const PRICING = "60000000-0000-4000-8000-000000000006";

const desktop = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 360, height: 800 } };

async function addSession(assignmentId: string, title: string, start: string): Promise<string> {
  const id = crypto.randomUUID();
  await ownerQuery(
    `INSERT INTO sessions (id, assignment_id, title, starts_at, duration_minutes, mode, place_or_link, scheduled_by)
     VALUES ($1, $2, $3, now() + $4::interval, 60, 'in person', 'AIC Room 1', $5)`,
    [id, assignmentId, title, start, ADMIN]
  );
  return id;
}

/** Counts in one vertical, because other tests add sessions for the same managers in other verticals. */
const countLink = (page: Page, label: string, vertical: string) =>
  page.getByRole("link", { name: `${label}, ${vertical}: ` });
async function countOf(page: Page, label: string, vertical: string): Promise<number> {
  await expect(page.locator("main h1")).toBeVisible();
  const link = countLink(page, label, vertical);
  // A vertical with no session this month has no row.
  return (await link.count()) === 0 ? 0 : Number(await link.textContent());
}

/** Sends a change from the page itself, so it carries the person's own cookie and origin. */
const post = (page: Page, url: string, body: object) =>
  page.evaluate(
    async ([to, data]) =>
      (await fetch(to as string, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }))
        .status,
    [url, body] as const
  );

const PATHS = [
  { tag: "1440", view: desktop, manager: PM1, mentor: SUNITA, mentorEmail: "sunita@aic.test.invalid", mentorName: "Sunita", founder: FARHAN, founderName: "Farhan Siddiqui", startup: "Kaveri Soil Sensors", vertical: "Emerging Tech", minutesAgo: 10 },
  { tag: "360", view: phone, manager: PM2, mentor: VIKRAM, mentorEmail: "vikram@aic.test.invalid", mentorName: "Vikram", founder: AARTI, founderName: "Aarti Patil", startup: "Deccan Folklore Studio", vertical: "Media and Entertainment", minutesAgo: 90 },
] as const;

for (const path of PATHS) {
  test(`the whole path at ${path.tag}: schedule, hold, write offline, reconnect, share, count`, async ({ browser }) => {
    const shot = (name: string) => `${SHOTS}/path-${name}-${path.tag}.png`;
    const pm = (await openAs(browser, path.manager, path.view)).page;
    const { page: mentor, context: mentorDevice } = await openAs(browser, path.mentor, path.view);
    const founder = (await openAs(browser, path.founder, path.view)).page;
    const title = `Dealer review ${path.tag}`;
    const start = new Date(Date.now() - path.minutesAgo * 60_000);
    const reports = `/reports?month=${istDay(start).slice(0, 7)}`;

    await pm.goto(reports);
    const heldBefore = await countOf(pm, "Held", path.vertical);
    const plannedBefore = await countOf(pm, "Planned", path.vertical);
    await checkPage(pm, "reports before", shot("1-reports-before"));

    // Schedule
    await pm.goto("/startups");
    await pm.getByRole("link", { name: path.startup }).click();
    await pm.getByRole("link", { name: "Schedule a session" }).click();
    await pm.getByLabel("Startup and mentor").selectOption({ label: await optionLike(pm, path.mentorName) });
    await pm.locator("#title").fill(title);
    await pm.locator("#date").fill(istDay(start));
    await pm.locator("#time").fill(istClock(start));
    await pm.locator("#place").fill("AIC Room 2");
    await pm.locator("#plan").fill("Compare dealer margins.");
    await pm.getByRole("button", { name: "Schedule a session" }).click();
    await expect(pm.getByText("That time has already passed.")).toBeVisible();
    await checkPage(pm, "schedule form", shot("2-schedule"));
    await pm.getByRole("button", { name: "Schedule anyway" }).click();
    await expect(pm.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const id = pm.url().split("/").at(-1) ?? "";

    const email = latestEmailText(path.mentorEmail);
    expect(email).toContain(`/sessions/${id}`);
    expect(email).not.toContain(path.startup);
    expect(email).not.toContain(title);

    // Hold it, with a founder reading along
    await founder.goto(`/sessions/${id}`);
    await mentor.goto(`/sessions/${id}`);
    const notes = mentor.getByLabel("Shared notes");
    if (path.tag === "360") {
      // The whole wrap-up is done from the keyboard.
      await pressOn(mentor, mentor.getByRole("link", { name: "Wrap up this session" }), "Enter");
      await checkPage(mentor, "wrap up step 1", shot("3-wrap-up-met"));
      await pressOn(mentor, mentor.getByRole("button", { name: "Yes, we met" }), "Enter");
      await expect(mentor.getByRole("heading", { name: "How did it go, and what's next?" })).toBeFocused();
      await tabTo(mentor, notes);
    }
    await notes.fill("We compared three dealers.");
    await expect(mentor.getByText("Saved", { exact: true })).toBeVisible();
    await expect(founder.getByText("We compared three dealers.")).toBeVisible({ timeout: 15_000 });

    // Offline
    await mentorDevice.setOffline(true);
    await notes.fill("We compared three dealers. The second one is best. Farhan and Aarti will call them.");
    await expect(mentor.getByText("Saved on this device", { exact: true })).toBeVisible();
    await expect(mentor.getByText("You are offline.", { exact: false })).toBeVisible();
    if (path.tag === "360") {
      await checkPage(mentor, "wrap up step 2 offline", shot("4-wrap-up-notes-offline"));
      await pressOn(mentor, mentor.getByRole("button", { name: "Next" }), "Enter");
      await expect(mentor.locator("#wrap-action")).toHaveValue("Farhan and Aarti will call them.");
      await pressOn(mentor, mentor.getByRole("button", { name: path.founderName }), "Space");
      await mentor.locator("#wrap-due").fill(istDay(new Date(Date.now() + 7 * 86_400_000)));
      await checkPage(mentor, "wrap up step 3 offline", shot("5-wrap-up-who-offline"));
      await pressOn(mentor, mentor.getByRole("button", { name: "Finish and share" }), "Enter");
      await expect(mentor.getByText("This is saved on your device", { exact: false })).toBeVisible();
    } else {
      await mentor.getByRole("button", { name: "Add an action" }).click();
      await mentor.getByLabel("Action 1", { exact: true }).last().fill("Call the second dealer");
      await mentor.getByLabel("Who is doing it").selectOption({ label: path.founderName });
      await mentor.getByLabel("Due date").fill(istDay(new Date(Date.now() + 7 * 86_400_000)));
      await mentor.getByRole("button", { name: "Finish and share" }).click();
      await expect(mentor.getByText("They will be shared when you are back online.", { exact: false })).toBeVisible();
      await checkPage(mentor, "room offline", shot("4-room-offline"));
    }
    expect(await ownerQuery("SELECT status FROM sessions WHERE id = $1", [id])).toEqual([{ status: "planned" }]);

    // Reconnect
    await mentorDevice.setOffline(false);
    await expect(
      mentor.getByText(path.tag === "360" ? "Your notes have been shared." : "Notes shared.", { exact: false })
    ).toBeVisible({ timeout: 15_000 });
    await checkPage(mentor, "shared", shot("6-shared"));
    expect(
      await ownerQuery(
        `SELECT s.status, n.body, (SELECT count(*)::int FROM next_actions a WHERE a.session_id = s.id) AS actions
         FROM sessions s JOIN session_notes n ON n.session_id = s.id WHERE s.id = $1`,
        [id]
      )
    ).toEqual([
      { status: "held", body: "We compared three dealers. The second one is best. Farhan and Aarti will call them.", actions: 1 },
    ]);
    expect(await mentor.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("aic-note")))).toEqual([]);

    // The founder sees the action and marks it done
    await expect(founder.getByText("The second one is best.", { exact: false })).toBeVisible({ timeout: 15_000 });
    await founder.getByRole("main").getByRole("listitem").filter({ hasText: /Call the second dealer|will call them/ })
      .getByRole("button", { name: "Mark done" }).click();
    await expect(founder.getByRole("button", { name: "Undo" })).toBeVisible();
    await checkPage(founder, "founder reads the notes", shot("7-founder"));

    // The dashboard changes, and the number opens its own list
    await pm.goto(reports);
    expect(await countOf(pm, "Held", path.vertical)).toBe(heldBefore + 1);
    expect(await countOf(pm, "Planned", path.vertical)).toBe(plannedBefore + 1);
    await checkPage(pm, "reports after", shot("8-reports-after"));
    await countLink(pm, "Held", path.vertical).click();
    await expect(pm.locator("#report-list-caption")).toBeVisible();
    await expect(pm.locator("tbody tr")).toHaveCount(heldBefore + 1);
    await expect(pm.getByRole("link", { name: title })).toBeVisible();
    await checkPage(pm, "held list", shot("9-held-list"));
  });
}

async function optionLike(page: Page, text: string): Promise<string> {
  return (await page.locator("#assignmentId option", { hasText: text }).textContent()) ?? "";
}

test("a mentor with pages already open loses them as soon as the assignment ends", async ({ browser }) => {
  const sessionId = await addSession(MALWA_ASSIGNMENT, "Catalogue review", "-10 minutes");
  const { page: startupTab, context } = await openAs(browser, VIKRAM, desktop);
  const roomTab = await context.newPage();
  await startupTab.goto(`/startups/${MALWA}`);
  await roomTab.goto(`/sessions/${sessionId}`);
  await roomTab.getByLabel("Shared notes").fill("Weavers want a simpler catalogue.");
  await expect(roomTab.getByText("Saved", { exact: true })).toBeVisible();
  await expect(startupTab.getByRole("heading", { level: 1, name: "Malwa Craft Collective" })).toBeVisible();
  await startupTab.screenshot({ path: `${SHOTS}/access-1-open-1440.png`, fullPage: true });

  const admin = (await openAs(browser, ADMIN, desktop)).page;
  await admin.goto(`/mentors/${VIKRAM}`);
  await admin.getByText("End work with Malwa Craft Collective").click();
  await checkPage(admin, "mentor page for an admin", `${SHOTS}/access-2-admin-ends-1440.png`);
  await admin.getByRole("button", { name: "End now" }).click();
  await expect(admin.getByText("Sessions with this mentor still to come: 1.", { exact: false })).toBeVisible();
  await admin.getByRole("button", { name: "End anyway" }).click();
  await expect(admin.getByText("End work with Malwa Craft Collective")).toBeHidden();
  const endedAt = Date.now();

  // The server refuses at once, whatever the open page still shows.
  expect(await post(roomTab, `/api/sessions/${sessionId}/notes`, { body: "Late words", baseVersion: 1, finish: null, lines: [], nothing: false, suggested: null })).toBe(403);
  // Nobody touches the mentor's tabs: they give up the record by themselves.
  for (const tab of [startupTab, roomTab]) {
    await expect(tab.getByRole("heading", { name: "You cannot see this page" })).toBeVisible({ timeout: 10_000 });
    await expect(tab.getByText("Malwa Craft Collective")).toHaveCount(0);
  }
  expect(Date.now() - endedAt).toBeLessThan(10_000);
  await startupTab.screenshot({ path: `${SHOTS}/access-3-gone-1440.png`, fullPage: true });

  await roomTab.goto("/sessions");
  await expect(roomTab.getByText("Weavers want a simpler catalogue.")).toBeVisible();
  await expect(roomTab.getByText("Malwa")).toHaveCount(0);
});

test("a mentor suggests a new time, the manager confirms it, moves it again and then cancels", async ({ browser }) => {
  const id = await addSession(SATPURA_ASSIGNMENT, "Crate rental check", "-2 hours");
  const mentor = (await openAs(browser, VIKRAM, phone)).page;
  const pm = (await openAs(browser, PM2, desktop)).page;
  const nextWeek = istDay(new Date(Date.now() + 7 * 86_400_000));

  await mentor.goto(`/sessions/${id}/wrap-up`);
  await mentor.getByRole("button", { name: "We moved it" }).click();
  await mentor.locator("#suggested-date").fill(nextWeek);
  await mentor.locator("#suggested-time").fill("20:00");
  await mentor.getByRole("button", { name: "Suggest this time" }).click();
  await expect(mentor.getByRole("heading", { name: "Thank you, Vikram.", exact: false })).toBeVisible();

  await pm.goto(`/sessions/${id}`);
  await expect(pm.getByText("Vikram Mehta suggests", { exact: false })).toBeVisible();
  await pm.getByRole("button", { name: "Confirm new time" }).click();
  await expect(pm.getByText("That is outside the times this mentor has shared.")).toBeVisible();
  await pm.getByRole("button", { name: "Move anyway" }).click();
  await expect(pm.getByText("The mentor suggested this time.", { exact: false })).toBeVisible();

  // The mentor is already busy at that hour.
  await addSession(SATPURA_ASSIGNMENT, "Release review", "9 days");
  const clash = (await ownerQuery<{ at: Date }>("SELECT starts_at AS at FROM sessions WHERE title = 'Release review'"))[0]?.at ?? new Date();
  await pm.getByText("Move this session").click();
  await pm.locator("#date").fill(istDay(clash));
  await pm.locator("#time").fill(istClock(clash));
  await pm.locator("#move-reason").fill("The founder asked for a later day.");
  await pm.getByRole("button", { name: "Move session" }).click();
  await expect(pm.getByText("The mentor already has a session at that time.")).toBeVisible();
  await pm.getByRole("button", { name: "Move anyway" }).click();
  await expect(pm.getByText("The founder asked for a later day.", { exact: false }).first()).toBeVisible();
  expect(await ownerQuery("SELECT 1 FROM session_changes WHERE session_id = $1", [id])).toHaveLength(2);
  await checkPage(pm, "moved session", `${SHOTS}/session-moved-1440.png`);

  await pm.getByText("Cancel this session").click();
  await pm.locator("#cancel-reason").fill("Crates are delayed.");
  await pm.getByRole("button", { name: "Cancel session" }).click();
  await expect(pm.getByText("Cancelled: Crates are delayed.")).toBeVisible();
});

test("anchor limits: the fourth startup is refused, an unusual length needs a reason", async ({ browser }) => {
  const admin = (await openAs(browser, ADMIN, desktop)).page;
  await admin.goto("/mentors");
  const assign = async (mentor: string, startup: string, months: string) => {
    await admin.locator("#mentorId").selectOption({ label: (await admin.locator("#mentorId option", { hasText: mentor }).textContent()) ?? "" });
    await admin.locator("#startupId").selectOption({ label: startup });
    await admin.locator("#months").fill(months);
    await admin.getByRole("button", { name: "Assign mentor" }).click();
  };
  await ownerQuery(
    `INSERT INTO profiles (id, full_name, role, status, adult_confirmed_at) VALUES ($1, 'Test Fullmentor', 'mentor', 'active', now())`,
    [person(99)]
  );
  for (const startup of [KAVERI, DECCAN, MALWA]) {
    await ownerQuery(
      `INSERT INTO mentor_assignments (startup_id, mentor_id, kind, starts_on, ends_on, status)
       VALUES ($1, $2, 'anchor', CURRENT_DATE, CURRENT_DATE + INTERVAL '7 months', 'active')`,
      [startup, person(99)]
    );
  }
  await admin.reload();
  await assign("Test Fullmentor", "Satpura Cold Chain", "6");
  await expect(admin.getByText("This mentor already supports 3 startups, which is the most allowed.")).toBeVisible();

  await assign("Kavita Sen", "Satpura Cold Chain", "12");
  await expect(admin.getByText("Write a reason to use a different length.", { exact: false })).toBeVisible();
  await expect(admin.locator("#overrideReason")).toBeFocused();
  await admin.locator("#overrideReason").fill("The grant runs for a full year.");
  await admin.getByRole("button", { name: "Assign mentor" }).click();
  await expect(admin.getByText("Kavita Sen is now an anchor for 1 of 2 to 3 startups.", { exact: false })).toBeVisible();
  await expect(admin.getByRole("row", { name: /Kavita Sen/ })).toContainText("1 of 2 to 3");
  await checkPage(admin, "mentors after assigning", `${SHOTS}/mentors-assigned-1440.png`);
  await ownerQuery("DELETE FROM profiles WHERE id = $1", [person(99)]);
});

test("two people change the same notes: both versions stay until one is chosen", async ({ browser }) => {
  const id = await addSession("50000000-0000-4000-8000-000000000002", "Audio pilot", "-30 minutes");
  const { page: mentor, context } = await openAs(browser, SUNITA, desktop);
  const pm = (await openAs(browser, PM1, desktop)).page;
  await mentor.goto(`/sessions/${id}`);
  await pm.goto(`/sessions/${id}`);
  await mentor.getByLabel("Shared notes").fill("Shared start.");
  await expect(mentor.getByText("Saved", { exact: true })).toBeVisible();
  await expect(pm.getByLabel("Shared notes")).toHaveValue("Shared start.", { timeout: 15_000 });

  await context.setOffline(true);
  await mentor.getByLabel("Shared notes").fill("Shared start. Mentor offline.");
  await pm.getByLabel("Shared notes").fill("Shared start. Manager online.");
  await expect(pm.getByText("Saved", { exact: true })).toBeVisible();
  await context.setOffline(false);
  await expect(mentor.getByText("Someone else changed these notes")).toBeVisible({ timeout: 15_000 });
  await expect(mentor.getByText("Shared start. Manager online.")).toBeVisible();
  await expect(mentor.getByText("Shared start. Mentor offline.")).toBeVisible();
  await checkPage(mentor, "two versions", `${SHOTS}/conflict-1440.png`);
  await mentor.getByRole("button", { name: "Use both" }).click();
  await expect(mentor.getByText("Saved", { exact: true })).toBeVisible();
  expect(await ownerQuery("SELECT body FROM session_notes WHERE session_id = $1", [id])).toEqual([
    { body: "Shared start. Manager online.\n\nShared start. Mentor offline." },
  ]);
});

test("the server refuses what each role may not do, whatever the page shows", async ({ browser }) => {
  const founder = (await openAs(browser, FARHAN, desktop)).page;
  await founder.goto(`/startups/${KAVERI}/edit`);
  await expect(founder.locator("#synopsis")).toBeVisible();
  await expect(founder.locator("#stage")).toHaveCount(0);
  const payload = { body: "x", baseVersion: 0, finish: null, lines: [], nothing: false, suggested: null };
  expect(await post(founder, `/api/startups/${KAVERI}`, { stage: "acceleration" })).toBe(403);
  expect(await post(founder, `/api/startups/${DECCAN}`, { synopsis: "Not mine" })).toBe(403);
  expect(await post(founder, `/api/sessions/${HELD}/notes`, payload)).toBe(403);
  expect(await post(founder, `/api/sessions/${PRICING}/cancel`, { reason: "No" })).toBe(403);
  expect(await post(founder, "/api/cohorts", { name: "X", startsOn: "2026-01-01", endsOn: "2026-02-01" })).toBe(403);
  await founder.goto("/reports");
  await expect(founder.getByRole("heading", { name: "You cannot see this page" })).toBeVisible();

  const specialist = (await openAs(browser, MEERA, desktop)).page;
  await specialist.goto(`/startups/${KAVERI}`);
  await expect(specialist.getByRole("heading", { level: 1, name: "Kaveri Soil Sensors" })).toBeVisible();
  await expect(specialist.getByText("Figures", { exact: true })).toHaveCount(0);
  expect(await specialist.content()).not.toContain("1250000");
  expect(await post(specialist, `/api/startups/${KAVERI}/figures`, { year: "2026-27", revenue: "1", funding: "1" })).toBe(403);
  expect(await post(specialist, "/api/assignments", { startupId: KAVERI, mentorId: MEERA, startsOn: "2026-12-01", months: "6", overrideReason: "" })).toBe(403);

  const otherManager = (await openAs(browser, PM2, desktop)).page;
  await otherManager.goto(`/startups/${KAVERI}`);
  await expect(otherManager.getByRole("heading", { name: "You cannot see this page" })).toBeVisible();
  expect(await post(otherManager, `/api/startups/${KAVERI}`, { synopsis: "Not mine" })).toBe(403);
  expect(await post(otherManager, `/api/sessions/${PRICING}/move`, { date: "2027-01-05", time: "10:00", reason: "x" })).toBe(403);

  // A request from another site carries no trusted origin.
  expect((await founder.request.post(`/api/startups/${KAVERI}`, { data: { synopsis: "x" }, headers: { origin: "https://evil.example.invalid" } })).status()).toBe(403);
  const visitor = await browser.newContext({ baseURL: "http://127.0.0.1:3010" });
  expect((await visitor.request.post("/api/pulse", { data: { sessionId: null }, headers: { origin: "http://127.0.0.1:3010" } })).status()).toBe(401);
});

const PAGES: ReadonlyArray<{ who: string; id: string; pages: ReadonlyArray<readonly [string, string]> }> = [
  {
    who: "admin",
    id: ADMIN,
    pages: [
      ["startups", "/startups"],
      ["startup-new", "/startups/new"],
      ["startup", `/startups/${KAVERI}`],
      ["startup-edit", `/startups/${KAVERI}/edit`],
      ["cohorts", "/cohorts"],
      ["sessions", "/sessions"],
      ["session-new", "/sessions/new"],
      ["mentors", "/mentors"],
      ["mentor", `/mentors/${SUNITA}`],
      ["reports", "/reports"],
    ],
  },
  {
    who: "mentor",
    id: SUNITA,
    pages: [
      ["startup", `/startups/${KAVERI}`],
      ["sessions", "/sessions"],
      ["session-planned", `/sessions/${PRICING}`],
      ["session-held", `/sessions/${HELD}`],
      ["wrap-up", `/sessions/${AUDIO_FEEDBACK}/wrap-up`],
      ["my-time", "/my-time"],
    ],
  },
  {
    who: "founder",
    id: FARHAN,
    pages: [
      ["startups", "/startups"],
      ["startup", `/startups/${KAVERI}`],
      ["startup-edit", `/startups/${KAVERI}/edit`],
      ["session-held", `/sessions/${HELD}`],
    ],
  },
];

for (const view of [desktop, phone]) {
  for (const lang of ["en", "hi"] as const) {
    for (const { who, id, pages } of PAGES) {
      const width = view.viewport.width;
      test(`${who} pages at ${width} in ${lang}`, async ({ browser }) => {
        const { page } = await openAs(browser, id, view, lang);
        const errors = collectConsoleErrors(page);
        for (const [name, url] of pages) {
          await page.goto(url);
          await expect(page.locator("main h1")).toBeVisible();
          await expect(page.locator("html")).toHaveAttribute("lang", lang);
          await checkPage(page, `${who} ${name} ${lang} ${width}`, `${SHOTS}/${who}-${name}-${lang}-${width}.png`);
          const scriptKb = await page.evaluate(
            () =>
              (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
                .filter((entry) => entry.initiatorType === "script" || entry.name.endsWith(".js"))
                .reduce((sum, entry) => sum + entry.encodedBodySize, 0) / 1024
          );
          expect(scriptKb, `script size on ${url}`).toBeGreaterThan(0);
          expect.soft(scriptKb, `script size on ${url}`).toBeLessThan(150);
        }
        expect(errors).toEqual([]);
      });
    }
  }
}

test("startup filters stay when you come back, and never reach the address", async ({ browser }) => {
  const { page } = await openAs(browser, ADMIN, phone);
  await page.goto("/startups");
  await page.getByLabel("Search by name").fill("a");
  await page.getByLabel("Stage").selectOption("acceleration");
  await expect(page.getByRole("link", { name: "Deccan Folklore Studio" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Kaveri Soil Sensors" })).toHaveCount(0);
  await page.getByRole("link", { name: "Deccan Folklore Studio" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Deccan Folklore Studio" })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel("Search by name")).toHaveValue("a");
  await expect(page.getByLabel("Stage")).toHaveValue("acceleration");
  expect(new URL(page.url()).search).toBe("");
});

test("screens hold up with nothing, one long record, very many, and an error", async ({ browser }) => {
  const manager = person(90);
  const startup = crypto.randomUUID();
  const mentor = person(91);
  const longName = "Vishakhapatnam Coastal Aquaculture Traceability and Smallholder Livelihood Cooperative Private Limited";
  await ownerQuery(
    `INSERT INTO profiles (id, full_name, role, status, adult_confirmed_at) VALUES
       ($1, 'Test Manager', 'portfolio_manager', 'active', now()),
       ($2, 'Venkatanarasimharajuvaripeta Krishnamurthy Subramaniam', 'mentor', 'active', now())`,
    [manager, mentor]
  );
  for (const view of [desktop, phone]) {
    const width = view.viewport.width;
    const { page } = await openAs(browser, manager, view);
    for (const [name, url] of [["startups", "/startups"], ["sessions", "/sessions"], ["new session", "/sessions/new"], ["reports", "/reports"]] as const) {
      await page.goto(url);
      await expect(page.locator("main h1")).toBeVisible();
      await checkPage(page, `empty ${name} ${width}`, `${SHOTS}/state-empty-${name.replace(" ", "-")}-${width}.png`);
    }
  }
  await ownerQuery(
    `INSERT INTO startups (id, name, cohort_id, stage, vertical, product_status, portfolio_manager_id)
     VALUES ($1, $2, '20000000-0000-4000-8000-000000000001', 'incubation', 'Emerging Tech', 'prototype', $3)`,
    [startup, longName, manager]
  );
  const [assignment] = await ownerQuery<{ id: string }>(
    `INSERT INTO mentor_assignments (startup_id, mentor_id, kind, starts_on, ends_on, status)
     VALUES ($1, $2, 'anchor', CURRENT_DATE, CURRENT_DATE + INTERVAL '7 months', 'active') RETURNING id`,
    [startup, mentor]
  );
  await ownerQuery(
    `INSERT INTO sessions (assignment_id, title, starts_at, duration_minutes, mode, place_or_link, scheduled_by)
     SELECT $1, $2 || n, now() + make_interval(hours => n), 30, 'in person', $3, $4 FROM generate_series(1, 200) n`,
    [assignment?.id, `Review ${"averylongwordwithoutspaces".repeat(3)} `, "Room ".repeat(40), manager]
  );
  const [first] = await ownerQuery<{ id: string }>(`SELECT id FROM sessions WHERE assignment_id = $1 ORDER BY starts_at LIMIT 1`, [assignment?.id]);
  for (const view of [desktop, phone]) {
    const width = view.viewport.width;
    const { page } = await openAs(browser, manager, view);
    for (const [name, url] of [["startups", "/startups"], ["startup", `/startups/${startup}`], ["session", `/sessions/${first?.id}`]] as const) {
      await page.goto(url);
      await expect(page.locator("main h1")).toBeVisible();
      await checkPage(page, `long ${name} ${width}`, `${SHOTS}/state-long-${name}-${width}.png`);
    }
    await page.goto("/sessions");
    await expect(page.locator("tbody tr")).toHaveCount(200);
    await checkPage(page, `200 sessions ${width}`);
    // The database refuses this character, which is the easiest honest way to make a page fail.
    await page.goto("/reports/list?month=2026-12&count=held&by=stage&value=%00");
    await expect(page.getByRole("heading", { name: "This page did not load" })).toBeVisible();
    await checkPage(page, `error ${width}`, `${SHOTS}/state-error-${width}.png`);
  }
});
