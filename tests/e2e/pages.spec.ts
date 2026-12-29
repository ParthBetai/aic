import { expect, test } from "@playwright/test";
import { checkPage, closePages, collectConsoleErrors, englishWords, openAs } from "./helpers";

test.afterEach(closePages);

const SHOTS = "docs/screenshots/gate3";
const person = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ADMIN, SUNITA, FARHAN] = [person(1), person(11), person(21)];
const KAVERI = "30000000-0000-4000-8000-000000000001";
const HELD = "60000000-0000-4000-8000-000000000001";
const AUDIO_FEEDBACK = "60000000-0000-4000-8000-000000000004";
const PRICING = "60000000-0000-4000-8000-000000000006";

const desktop = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 360, height: 800 } };

const PAGES: ReadonlyArray<{ who: string; id: string; pages: ReadonlyArray<readonly [string, string]> }> = [
  {
    who: "admin",
    id: ADMIN,
    pages: [
      ["today", "/today"],
      ["journeys", "/journeys"],
      ["me", "/me"],
      ["people", "/people"],
      ["person", `/people/${SUNITA}`],
      ["data-requests", "/data-requests"],
      ["data-request", "/data-requests/92000000-0000-4000-8000-000000000001"],
      ["startups", "/startups"],
      ["startup-new", "/startups/new"],
      ["startup", `/startups/${KAVERI}`],
      ["startup-edit", `/startups/${KAVERI}/edit`],
      ["cohorts", "/cohorts"],
      ["sessions", "/sessions"],
      ["session-new", "/sessions/new"],
      ["mentors", "/mentors"],
      ["mentor", `/mentors/${SUNITA}`],
      ["find-mentor", "/requests/40000000-0000-4000-8000-000000000003"],
      ["reports", "/reports"],
    ],
  },
  {
    who: "mentor",
    id: SUNITA,
    pages: [
      ["home", "/home"],
      ["journeys", "/journeys"],
      ["me", "/me"],
      ["startup", `/startups/${KAVERI}`],
      ["sessions", "/sessions"],
      ["session-planned", `/sessions/${PRICING}`],
      ["session-held", `/sessions/${HELD}`],
      ["wrap-up", `/sessions/${AUDIO_FEEDBACK}/wrap-up`],
      ["my-time", "/my-time"],
      ["notice", "/notice"],
    ],
  },
  {
    who: "founder",
    id: FARHAN,
    pages: [
      ["home", "/home"],
      ["journeys", "/journeys"],
      ["help", "/help"],
      ["my-data", "/my-data"],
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
      for (const [name, url] of pages) {
        const width = view.viewport.width;
        test(`${who} ${name} at ${width} in ${lang}`, async ({ browser }) => {
          const { page } = await openAs(browser, id, view, lang);
          const errors = collectConsoleErrors(page);
          const addresses: string[] = [];
          page.on("request", (request) => addresses.push(decodeURIComponent(request.url())));
          await page.goto(url);
          await expect(page.locator("main h1")).toBeVisible();
          await expect(page.locator("html")).toHaveAttribute("lang", lang);
          await checkPage(page, `${who} ${name} ${lang} ${width}`, `${SHOTS}/${who}-${name}-${lang}-${width}.png`);
          for (const between of view === desktop ? [1024, 768] : []) {
            await page.setViewportSize({ width: between, height: 900 });
            expect(await page.evaluate(() => document.documentElement.scrollWidth), `sideways scroll at ${between}`).toBeLessThanOrEqual(between);
          }
          if (lang === "hi") expect(await englishWords(page), `English left on ${url}`).toEqual([]);
          const scriptKb = await page.evaluate(
            () =>
              (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
                .filter((entry) => entry.initiatorType === "script" || entry.name.endsWith(".js"))
                .reduce((sum, entry) => sum + entry.encodedBodySize, 0) / 1024
          );
          expect(scriptKb, `script size on ${url}`).toBeGreaterThan(0);
          expect.soft(scriptKb, `script size on ${url}`).toBeLessThan(150);
          expect(errors).toEqual([]);
          // Nothing personal in an address: no email, no phone number, no name.
          expect(addresses.filter((address) => /@|\+91|deshmukh|iyer|sunita|farhan|siddiqui|rao\b/i.test(address))).toEqual([]);
        });
      }
    }
  }
}
