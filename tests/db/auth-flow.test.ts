import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import { NextRequest } from "next/server";
import { Client } from "pg";
import { z } from "zod";
import { openRoute } from "@/features/auth/guard";
import { en } from "@/i18n/en";
import { closeDbPools } from "@/lib/db";
import { resetServerEnvCache } from "@/lib/env";
import { getLocalInboxDir, readLocalInbox } from "@/lib/email";
import { computeTotpCode } from "@/lib/crypto";
import {
  acceptInvitation,
  beginMfaEnrollment,
  createInvitation,
  getCurrentSessionUser,
  lookupInvitationByToken,
  requestSignInOtp,
  revokeCurrentSession,
  verifyMfaForSession,
  verifySignInOtp,
} from "@/features/auth/service";
import { listOwnSessions, revokeAllOwnSessions } from "@/features/auth/repo";

const ADMIN_URL =
  process.env.DATABASE_ADMIN_URL ??
  "postgres://aic_owner:local_dev_owner_change_me@127.0.0.1:5432/aic_workspace";
const APP_URL =
  process.env.DATABASE_URL ??
  "postgres://aic_app:local_dev_app_change_me@127.0.0.1:5432/aic_workspace";
const AUTH_URL =
  process.env.DATABASE_AUTH_URL ??
  "postgres://aic_auth:local_dev_auth_change_me@127.0.0.1:5432/aic_workspace";

const ADMIN_ID = "10000000-0000-4000-8000-000000000001";
const INBOX_DIR = getLocalInboxDir();

function extractLatestOtp(recipientEmail: string): string {
  const email = readLocalInbox().find((m) => m.to.toLowerCase() === recipientEmail.toLowerCase());
  if (!email) throw new Error(`No email found for ${recipientEmail}`);
  const match = email.text.match(/\b(\d{6})\b/);
  if (!match?.[1]) throw new Error("No 6-digit OTP found in email body");
  return match[1];
}

describe("end-to-end auth flow for all four roles", () => {
  const savedAdminUrl = process.env.DATABASE_ADMIN_URL;

  beforeAll(async () => {

    const owner = new Client({ connectionString: ADMIN_URL });
    await owner.connect();
    try {
      await owner.query(`DELETE FROM auth_rate_limits`);
      await owner.query(`DELETE FROM auth_otp_codes`);
      await owner.query(`DELETE FROM auth_sessions`);
      await owner.query(`DELETE FROM auth_mfa`);
    } finally {
      await owner.end();
    }

    // Confirm runtime auth works with DATABASE_ADMIN_URL completely absent.
    delete process.env.DATABASE_ADMIN_URL;
    process.env.DATABASE_URL = APP_URL;
    process.env.DATABASE_AUTH_URL = AUTH_URL;
    process.env.AUTH_SECRET = "test-auth-secret-minimum-32-bytes-long-value";
    process.env.MFA_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
    process.env.APP_ORIGIN = "http://127.0.0.1:3000";
    process.env.EMAIL_TRANSPORT = "file";
    process.env.EMAIL_FROM = "noreply@aic.test.invalid";
    resetServerEnvCache();

    fs.rmSync(INBOX_DIR, { recursive: true, force: true });
  });

  afterAll(async () => {
    const client = new Client({ connectionString: ADMIN_URL });
    await client.connect();
    try {
      await client.query(`DELETE FROM auth_rate_limits`);
      await client.query(`DELETE FROM auth_otp_codes`);
      await client.query(`DELETE FROM auth_sessions`);
      await client.query(`DELETE FROM auth_mfa`);
      await client.query(`DELETE FROM invitations WHERE email_normalized LIKE 'new-%@aic.test.invalid'`);
      await client.query(
        `DELETE FROM profiles WHERE id IN (SELECT person_id FROM contact_emails WHERE email_normalized LIKE 'new-%@aic.test.invalid')`
      );
    } finally {
      await client.end();
    }
    await closeDbPools();
    if (savedAdminUrl) process.env.DATABASE_ADMIN_URL = savedAdminUrl;
    fs.rmSync(INBOX_DIR, { recursive: true, force: true });
  });

  it("refuses joining without 18+ confirmation and leaves no account behind", async () => {
    const invite = await createInvitation({
      adminUserId: ADMIN_ID,
      email: "new-founder@aic.test.invalid",
      role: "founder",
    });
    const token = new URL(invite?.joinUrl ?? "").searchParams.get("token");
    expect(token).toBeTruthy();
    expect(invite?.joinUrl).not.toContain("new-founder");

    const lookup = await lookupInvitationByToken(token!, "198.51.100.1");
    expect(lookup.valid).toBe(true);

    const refused = await acceptInvitation({
      token: token!,
      fullName: "Underage Attempt",
      language: "en",
      adultConfirmed: false,
      consentPhoneReminders: false,
      consentSpeechToText: false,
      userAgent: "Vitest",
    });
    expect(refused).toEqual({ ok: false, reason: "adult_required" });

    const client = new Client({ connectionString: ADMIN_URL });
    await client.connect();
    try {
      const res = await client.query(
        `SELECT count(*)::int AS n FROM contact_emails WHERE email_normalized = 'new-founder@aic.test.invalid'`
      );
      expect(res.rows[0]?.n).toBe(0);
    } finally {
      await client.end();
    }

    const accepted = await acceptInvitation({
      token: token!,
      fullName: "New Founder",
      language: "hi",
      adultConfirmed: true,
      consentPhoneReminders: false,
      consentSpeechToText: false,
      userAgent: "Vitest Chrome/130.0",
    });
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;

    const sessionUser = await getCurrentSessionUser(accepted.rawToken);
    expect(sessionUser?.role).toBe("founder");
    expect(sessionUser?.mfaRequired).toBe(false);

    const secondTry = await lookupInvitationByToken(token!, "198.51.100.1");
    expect(secondTry.valid).toBe(false);

    await revokeCurrentSession(accepted.rawToken);
    expect(await getCurrentSessionUser(accepted.rawToken)).toBeNull();
  });

  it("signs in admin and portfolio manager with OTP + TOTP second step + recovery code", async () => {
    for (const email of ["admin@aic.test.invalid", "pm1@aic.test.invalid"]) {
      const req = await requestSignInOtp(email, "198.51.100.2");
      expect(req.ok).toBe(true);
      const otp = extractLatestOtp(email);

      const ver = await verifySignInOtp({ email, code: otp, userAgent: "Vitest", clientIp: "198.51.100.2" });
      expect(ver.ok).toBe(true);
      if (!ver.ok) return;

      expect(ver.user.mfaRequired).toBe(true);
      expect(ver.user.mfaVerified).toBe(false);

      const enrollment = await beginMfaEnrollment(ver.user);
      expect(enrollment.alreadyEnrolled).toBe(false);
      expect(enrollment.secretBase32).toBeTruthy();
      expect(enrollment.qrDataUrl).toContain("data:image/png;base64,");

      const totp = computeTotpCode(enrollment.secretBase32!);
      const mfaOk = await verifyMfaForSession({ user: ver.user, code: totp, clientIp: "198.51.100.2" });
      expect(mfaOk.ok).toBe(true);
      if (!mfaOk.ok) return;
      expect(mfaOk.recoveryCodesShownOnce).toHaveLength(8);

      expect(await getCurrentSessionUser(ver.rawToken)).toBeNull();
      const verifiedUser = await getCurrentSessionUser(mfaOk.rawToken);
      expect(verifiedUser?.mfaVerified).toBe(true);

      const replay = await verifySignInOtp({ email, code: otp, userAgent: "Vitest", clientIp: "198.51.100.2" });
      expect(replay.ok).toBe(false);

      const before = await listOwnSessions(ver.user.id);
      expect(before.length).toBeGreaterThanOrEqual(1);
      await revokeAllOwnSessions(ver.user.id);
      expect(await getCurrentSessionUser(mfaOk.rawToken)).toBeNull();
    }
  });

  it("lets only the newest invitation work, and never retires one for an email that did not leave", async () => {
    const invite = (role: "admin" | "mentor") => createInvitation({ adminUserId: ADMIN_ID, email: "new-mentor@aic.test.invalid", role });
    const open = (link: string | undefined) => lookupInvitationByToken(new URL(link ?? "").searchParams.get("token") ?? "", "198.51.100.8");
    const wrong = await invite("admin");
    const right = await invite("mentor");
    expect((await open(wrong?.joinUrl)).valid).toBe(false);
    expect(await open(right?.joinUrl)).toMatchObject({ valid: true, role: "mentor" });

    // Nothing listens on this port, so the next email cannot leave.
    Object.assign(process.env, { EMAIL_TRANSPORT: "smtp", SMTP_HOST: "127.0.0.1", SMTP_PORT: "1" });
    resetServerEnvCache();
    try {
      expect(await invite("mentor")).toBeNull();
    } finally {
      process.env.EMAIL_TRANSPORT = "file";
      resetServerEnvCache();
    }
    expect((await open(right?.joinUrl)).valid).toBe(true);
  });

  it("keeps the newer of two invitations sent at the same moment, and the notice the person read", async () => {
    const sent = await Promise.all(["admin", "mentor"].map((role) => createInvitation({ adminUserId: ADMIN_ID, email: "two@aic.test.invalid", role: role as "admin" | "mentor" })));
    const tokens = sent.map((invitation) => new URL(invitation?.joinUrl ?? "").searchParams.get("token") ?? "");
    const valid = await Promise.all(tokens.map(async (token) => (await lookupInvitationByToken(token, "198.51.100.8")).valid));
    expect(valid.filter(Boolean)).toHaveLength(1);

    const owner = new Client({ connectionString: ADMIN_URL });
    await owner.connect();
    try {
      await owner.query(`INSERT INTO notices (version, language, body, published_at) VALUES ('8.0-read', 'en', 'Read', now()), ('9.0-newer', 'en', 'Newer', now() + INTERVAL '1 second')`);
      const joined = await acceptInvitation({
        token: tokens[valid.indexOf(true)] ?? "", fullName: "Two Invitations", language: "en", adultConfirmed: true, noticeVersion: "8.0-read",
        consentPhoneReminders: false, consentSpeechToText: false, userAgent: null,
      });
      if (!joined.ok) throw new Error("joining failed");
      const { rows } = await owner.query(`SELECT DISTINCT notice_version FROM consents WHERE person_id = $1`, [joined.user.id]);
      expect(rows).toEqual([{ notice_version: "8.0-read" }]);
    } finally {
      await owner.query(`DELETE FROM notices WHERE version IN ('8.0-read', '9.0-newer')`);
      await owner.end();
    }
  });

  it("answers in plain words and logs no address when a mail server refuses one", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const refusal = Object.assign(new Error("550 <farhan@aic.test.invalid> rejected"), { code: "EENVELOPE", rejected: ["farhan@aic.test.invalid"] });
    const route = openRoute(z.object({}), () => Promise.reject(refusal));
    const origin = "http://127.0.0.1:3000";
    const response = await route(new NextRequest(`${origin}/api/auth/request-otp`, { method: "POST", headers: { origin }, body: "{}" }));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: en.auth.noAnswer });
    expect(log.mock.calls).toEqual([["Request failed", { code: "EENVELOPE" }]]);
    log.mockRestore();
  });

  it("keeps a used sign-in going for 12 more hours, but never past seven days", async () => {
    await requestSignInOtp("kavita@aic.test.invalid", "198.51.100.9");
    const code = extractLatestOtp("kavita@aic.test.invalid");
    const signedIn = await verifySignInOtp({ email: "kavita@aic.test.invalid", code, userAgent: "Vitest", clientIp: "198.51.100.9" });
    if (!signedIn.ok) throw new Error("sign in failed");
    const owner = new Client({ connectionString: ADMIN_URL });
    await owner.connect();
    try {
      const hoursLeft = async (age: string) => {
        await owner.query("UPDATE auth_sessions SET created_at = now() - $2::interval WHERE id = $1", [signedIn.user.sessionId, age]);
        await getCurrentSessionUser(signedIn.rawToken);
        const { rows } = await owner.query<{ hours: number }>(
          "SELECT round(extract(epoch FROM expires_at - now()) / 3600)::int AS hours FROM auth_sessions WHERE id = $1",
          [signedIn.user.sessionId]
        );
        return rows[0]?.hours;
      };
      expect(await hoursLeft("1 day")).toBe(12);
      expect(await hoursLeft("6 days 21 hours")).toBe(3);
      await hoursLeft("7 days 1 minute");
      expect(await getCurrentSessionUser(signedIn.rawToken)).toBeNull();
    } finally {
      await owner.end();
    }
  });

  it("returns neutral success for unknown emails, locks OTP after 5 wrong tries, and signs in mentor & founder", async () => {
    const unknown = await requestSignInOtp("nobody@aic.test.invalid", "198.51.100.3");
    expect(unknown.ok).toBe(true);
    expect(readLocalInbox().some((m) => m.to === "nobody@aic.test.invalid")).toBe(false);

    await requestSignInOtp("sunita@aic.test.invalid", "198.51.100.3");
    const mentorOtp = extractLatestOtp("sunita@aic.test.invalid");

    for (let i = 0; i < 5; i += 1) {
      const bad = await verifySignInOtp({
        email: "sunita@aic.test.invalid",
        code: mentorOtp === "000000" ? "111111" : "000000",
        userAgent: "Vitest",
        clientIp: "198.51.100.3",
      });
      expect(bad.ok).toBe(false);
    }
    const locked = await verifySignInOtp({
      email: "sunita@aic.test.invalid",
      code: mentorOtp,
      userAgent: "Vitest",
      clientIp: "198.51.100.3",
    });
    expect(locked.ok).toBe(false);

    await requestSignInOtp("sunita@aic.test.invalid", "198.51.100.3");
    const freshMentorOtp = extractLatestOtp("sunita@aic.test.invalid");
    const mentorOk = await verifySignInOtp({
      email: "sunita@aic.test.invalid",
      code: freshMentorOtp,
      userAgent: "Vitest",
      clientIp: "198.51.100.3",
    });
    expect(mentorOk.ok).toBe(true);
    if (mentorOk.ok) {
      expect(mentorOk.user.role).toBe("mentor");
      expect(mentorOk.user.mfaRequired).toBe(false);
      await revokeCurrentSession(mentorOk.rawToken);
    }

    await requestSignInOtp("farhan@aic.test.invalid", "198.51.100.4");
    const founderOtp = extractLatestOtp("farhan@aic.test.invalid");
    const founderOk = await verifySignInOtp({
      email: "farhan@aic.test.invalid",
      code: founderOtp,
      userAgent: "Vitest",
      clientIp: "198.51.100.4",
    });
    expect(founderOk.ok).toBe(true);
    if (founderOk.ok) {
      expect(founderOk.user.role).toBe("founder");
      expect(founderOk.user.mfaRequired).toBe(false);
      await revokeCurrentSession(founderOk.rawToken);
    }
  });
});
