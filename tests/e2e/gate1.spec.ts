import crypto from "node:crypto";
import { test, expect } from "@playwright/test";
import { computeTotpCode } from "@/lib/crypto";
import {
  checkPage,
  collectConsoleErrors,
  latestEmailText,
  ownerQuery,
  pressOn,
  requestCodeAndSignIn,
  tabTo,
  typeInto,
} from "./helpers";

const SHOTS = "docs/screenshots/gate1";
const VIEWS = [
  { width: 1440, height: 900, lang: "en" },
  { width: 1440, height: 900, lang: "hi" },
  { width: 360, height: 800, lang: "en" },
  { width: 360, height: 800, lang: "hi" },
] as const;
const WORDS = {
  en: { signOut: "Sign out", confirm: "Confirm and continue", stopTour: "Stop the tour" },
  hi: { signOut: "साइन आउट करें", confirm: "पुष्टि करें और आगे बढ़ें", stopTour: "दिखाना बंद करें" },
};

for (const view of VIEWS) {
  const tag = `${view.lang}-${view.width}`;

  test.describe(tag, () => {
    test.use({ viewport: { width: view.width, height: view.height } });
    test.beforeEach(async ({ context, baseURL }) => {
      await context.addCookies([{ name: "aic_lang", value: view.lang, url: baseURL ?? "" }]);
    });

    test("component page and sign in page", async ({ page }) => {
      const errors = collectConsoleErrors(page);
      await page.goto("http://127.0.0.1:3011/dev/ui");
      await checkPage(page, `/dev/ui ${tag}`, `${SHOTS}/dev-ui-${tag}.png`);
      await page.goto("/sign-in");
      await checkPage(page, `/sign-in ${tag}`, `${SHOTS}/sign-in-${tag}.png`);
      expect(errors).toEqual([]);
    });

    for (const role of ["admin", "portfolio_manager", "mentor", "founder"] as const) {
      test(`${role} joins, signs out, signs in and signs out by keyboard`, async ({ page }) => {
        const errors = collectConsoleErrors(page);
        const words = WORDS[view.lang];
        const email = `e2e-${role.replace("_", "-")}-${tag}@aic.test.invalid`;
        const token = crypto.randomBytes(32).toString("base64url");
        await ownerQuery(
          `INSERT INTO invitations (email_normalized, token_hash, role, expires_at, invited_by)
           VALUES ($1, $2, $3, now() + INTERVAL '1 day', '10000000-0000-4000-8000-000000000001')`,
          [email, crypto.createHash("sha256").update(token).digest("hex"), role]
        );
        const start = role === "mentor" || role === "founder" ? "**/home" : "**/today";
        const signOut = page.getByRole("button", { name: words.signOut, exact: true });

        await page.goto(`/join?token=${token}`);
        // The join page is the same for every role, so one scan of it per view is enough.
        if (role === "founder") await checkPage(page, `/join ${tag}`, `${SHOTS}/join-${tag}.png`);
        await typeInto(page, page.locator("#join-full-name"), "Test Person");
        await pressOn(page, page.locator("#join-adult"), "Space");
        await pressOn(page, page.locator("main form button[type=submit]"), "Enter");

        let recoveryCode = "";
        if (role === "admin" || role === "portfolio_manager") {
          await page.waitForURL("**/mfa");
          if (role === "admin") await checkPage(page, `/mfa ${tag}`, `${SHOTS}/mfa-${tag}.png`);
          const secret = (await page.locator("main code").textContent()) ?? "";
          await typeInto(page, page.locator("#mfa-code"), computeTotpCode(secret));
          await page.keyboard.press("Enter");
          await expect(page.locator("#mfa-recovery-ack")).toBeVisible();
          recoveryCode = (await page.locator("main li code").first().textContent()) ?? "";
          await pressOn(page, page.locator("#mfa-recovery-ack"), "Space");
          await pressOn(page, page.getByRole("button", { name: words.confirm }), "Enter");
        }
        await page.waitForURL(start);
        // Someone new is shown around at once, and can stop that without a mouse.
        const tour = page.getByRole("dialog");
        await expect(tour.getByRole("heading")).toBeFocused();
        await pressOn(page, tour.getByRole("button", { name: words.stopTour }), "Enter");
        await expect(tour).toHaveCount(0);
        // A cookie that lasted only 12 hours signed people out in the middle of their work.
        const cookie = (await page.context().cookies()).find(({ name }) => name === "__Host-aic_session");
        expect((cookie?.expires ?? 0) - Date.now() / 1000).toBeGreaterThan(6 * 24 * 3600);
        await page.goto("/me");
        await expect(page.locator("html")).toHaveAttribute("lang", view.lang);
        await checkPage(page, `/me ${role} ${tag}`, `docs/screenshots/gate3/me-${role}-${tag}.png`);
        await pressOn(page, signOut, "Enter");
        await page.waitForURL("**/sign-in?signedOut=1");

        await requestCodeAndSignIn(page, email);
        if (recoveryCode) {
          await page.waitForURL("**/mfa");
          await typeInto(page, page.locator("#mfa-code"), recoveryCode);
          await page.keyboard.press("Enter");
        }
        await page.waitForURL(start);
        await page.goto("/me");
        await pressOn(page, signOut, "Enter");
        await page.waitForURL("**/sign-in?signedOut=1");
        await page.goto("/me");
        await expect(page).toHaveURL(/sign-in/);
        expect(errors).toEqual([]);
      });
    }
  });
}

test("production refuses the component page", async ({ request }) => {
  expect((await request.get("/dev/ui")).status()).toBe(404);
});

test("an admin invites a person, and the language switch keeps the page", async ({ page }) => {
  await page.goto("/sign-in");
  await requestCodeAndSignIn(page, "admin@aic.test.invalid");
  await page.waitForURL("**/mfa");
  await page.getByRole("button", { name: "हिन्दी" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveURL(/\/mfa$/);

  const secret = (await page.locator("main code").textContent()) ?? "";
  await page.locator("#mfa-code").fill(computeTotpCode(secret));
  await page.keyboard.press("Enter");
  await page.locator("#mfa-recovery-ack").check();
  await page.getByRole("button", { name: "Confirm and continue" }).click();
  await page.waitForURL("**/today");

  await page.goto("/people");
  await typeInto(page, page.locator("#invite-email"), "e2e-invited@aic.test.invalid");
  await tabTo(page, page.getByRole("button", { name: "Send invitation" }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("Invitation sent.")).toBeVisible();
  expect(latestEmailText("e2e-invited@aic.test.invalid")).toContain("/join?token=");
});
