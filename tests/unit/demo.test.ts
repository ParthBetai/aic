import { describe, expect, it } from "vitest";
import { demoSettings, isDemo, isInvented } from "@/lib/demo";

const owner = "postgres://owner:secret@db.example:5432/demo?sslmode=require";
const host = { DATABASE_URL_UNPOOLED: owner, DATABASE_URL: owner.replace("db.", "db-pooler."), VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "demo.example" };

describe("a demo", () => {
  it("is off unless the build switches it on", () => expect(isDemo).toBe(false));

  it("never lets the app connect as the owner, and gives each account its own password", () => {
    const { DATABASE_URL, DATABASE_AUTH_URL, AUTH_SECRET, MFA_ENCRYPTION_KEY, APP_ORIGIN } = demoSettings(host);
    const [app, auth] = [new URL(DATABASE_URL ?? ""), new URL(DATABASE_AUTH_URL ?? "")];
    expect([app.username, auth.username, app.hostname, app.search]).toEqual(["aic_app", "aic_auth", "db-pooler.example", "?sslmode=require"]);
    expect(new Set([app.password, auth.password, AUTH_SECRET, MFA_ENCRYPTION_KEY, "secret"]).size).toBe(5);
    expect(APP_ORIGIN).toBe("https://demo.example");
  });

  it("says what to do without a database, and shows codes for invented addresses only", () => {
    expect(() => demoSettings({})).toThrow(/add Neon/);
    expect(isInvented("Farhan@aic.test.invalid ")).toBe(true);
    for (const real of ["someone@gmail.com", "x@invalid.com", "x@aic.test.invalid.com"]) expect(isInvented(real)).toBe(false);
  });
});
