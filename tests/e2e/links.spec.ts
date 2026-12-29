import { expect, test } from "@playwright/test";
import { closePages, openAs } from "./helpers";

test.afterEach(closePages);

const person = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ROLES = [["admin", person(1)], ["portfolio manager", person(2)], ["mentor", person(11)], ["founder", person(21)]] as const;
const AT_ONCE = 6;
/** Other tests add hundreds of sessions, and "Earlier month" never ends. */
const OF_EACH_KIND = 12;
/** A number in a report is one kind, whichever month, cohort, stage or field it is for. */
const kindOf = (link: string) => link.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ":id").replace(/month=[\d-]+/, "month").replace(/value=[^&]+/, "value");

for (const [role, id] of ROLES) {
  test(`every link leads somewhere for the ${role}`, async ({ browser }) => {
    // Several hundred pages, once the other tests have filled the database. The usual limit is for one thing a person does.
    test.setTimeout(150_000);
    const { context } = await openAs(browser, id);
    const seen = new Set(["/"]);
    const kinds = new Map<string, number>();
    const broken: string[] = [];
    const waiting = ["/"];
    while (waiting.length > 0) {
      const found = await Promise.all(
        waiting.splice(0, AT_ONCE).map(async (address) => {
          const response = await context.request.get(address);
          const html = await response.text();
          // A page that streams has already answered 200 when it finds out it must refuse, so the words count too.
          if (response.status() !== 200 || html.includes("You cannot see this page</h1>") || response.url().includes("/sign-in")) {
            broken.push(`${address}: ${response.status()}`);
          }
          return [...html.matchAll(/<a\s[^>]*?href="(\/[^"#]*)/g)].map(([, link]) => (link ?? "").replaceAll("&amp;", "&"));
        })
      );
      for (const link of found.flat()) {
        const n = kinds.get(kindOf(link)) ?? 0;
        if (seen.has(link) || n >= OF_EACH_KIND) continue;
        seen.add(link);
        kinds.set(kindOf(link), n + 1);
        waiting.push(link);
      }
    }
    expect(broken).toEqual([]);
    expect(kinds.size).toBeGreaterThan(8);
  });
}
