import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import { Client } from "pg";
import { closeDbPools } from "@/lib/db";
import { resetServerEnvCache } from "@/lib/env";
import { getLocalInboxDir, readLocalInbox } from "@/lib/email";
import { computeTotpCode } from "@/lib/crypto";
import {
  beginMfaEnrollment,
  getCurrentSessionUser,
  lookupInvitationByToken,
  requestSignInOtp,
  resetUserMfa,
  verifyMfaForSession,
  verifySignInOtp,
} from "@/features/auth/service";

const ADMIN_URL =
  process.env.DATABASE_ADMIN_URL ??
  "postgres://aic_owner:local_dev_owner_change_me@127.0.0.1:5432/aic_workspace";
const APP_URL =
  process.env.DATABASE_URL ??
  "postgres://aic_app:local_dev_app_change_me@127.0.0.1:5432/aic_workspace";
const AUTH_URL =
  process.env.DATABASE_AUTH_URL ??
  "postgres://aic_auth:local_dev_auth_change_me@127.0.0.1:5432/aic_workspace";

const IDS = {
  admin: "10000000-0000-4000-8000-000000000001",
  pm1: "10000000-0000-4000-8000-000000000002",
  startup1: "30000000-0000-4000-8000-000000000001",
  founder2a: "10000000-0000-4000-8000-000000000023",
};
const INBOX_DIR = getLocalInboxDir();

function extractLatestOtp(recipientEmail: string): string {
  const email = readLocalInbox().find((m) => m.to.toLowerCase() === recipientEmail.toLowerCase());
  if (!email) throw new Error(`No email found for ${recipientEmail}`);
  const match = email.text.match(/\b(\d{6})\b/);
  if (!match?.[1]) throw new Error("No 6-digit OTP found");
  return match[1];
}

describe("Part A hardening: aic_auth isolation, IP rate limits, TOTP replay, MFA reset, and content-free audit", () => {
  const savedAdminUrl = process.env.DATABASE_ADMIN_URL;

  beforeAll(async () => {

    // Running app environment MUST NOT have DATABASE_ADMIN_URL!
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
    // Clear auth tables so prior DB test suites do not pollute MFA/rate-limit state.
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
  });

  afterAll(async () => {
    const client = new Client({ connectionString: ADMIN_URL });
    await client.connect();
    try {
      await client.query(`DELETE FROM auth_rate_limits`);
      await client.query(`DELETE FROM auth_otp_codes`);
      await client.query(`DELETE FROM auth_sessions`);
      await client.query(`DELETE FROM auth_mfa`);
      await client.query(`DELETE FROM audit_log WHERE action IN ('mfa_reset', 'sign_in_otp', 'mfa_enrolled', 'mfa_verified', 'record_updated')`);
      await client.query(`UPDATE startups SET synopsis = 'Low-cost soil moisture sensors for smallholder cotton farms.' WHERE id = $1`, [IDS.startup1]);
      await client.query(`UPDATE profiles SET role = 'founder' WHERE id = $1`, [IDS.founder2a]);
    } finally {
      await client.end();
    }
    await closeDbPools();
    if (savedAdminUrl) process.env.DATABASE_ADMIN_URL = savedAdminUrl;
    fs.rmSync(INBOX_DIR, { recursive: true, force: true });
  });

  it("proves aic_auth is unprivileged and cannot read domain data like startups or startup_finances", async () => {
    const client = new Client({ connectionString: AUTH_URL });
    await client.connect();
    try {
      const roleCheck = await client.query<{ usr: string; bypass: boolean; superuser: boolean }>(
        `SELECT current_user AS usr, rolbypassrls AS bypass, rolsuper AS superuser FROM pg_roles WHERE rolname = current_user`
      );
      expect(roleCheck.rows[0]).toEqual({ usr: "aic_auth", bypass: false, superuser: false });
      await expect(client.query(`SELECT * FROM startups`)).rejects.toThrow(/permission denied/);
      await expect(client.query(`SELECT * FROM startup_finances`)).rejects.toThrow(/permission denied/);
      await expect(client.query(`SELECT * FROM session_notes`)).rejects.toThrow(/permission denied/);
      await expect(client.query(`SELECT * FROM audit_log`)).rejects.toThrow(/permission denied/);
    } finally {
      await client.end();
    }
  });

  it("blocks TOTP replay within the same 30-second window and supports admin MFA reset", async () => {
    // Sign in PM1 and enroll MFA (with DATABASE_ADMIN_URL unset!)
    const fixedNow = 1_798_000_200_000;
    await requestSignInOtp("pm1@aic.test.invalid", "198.51.100.10");
    const pmOtp = extractLatestOtp("pm1@aic.test.invalid");
    const pmSession = await verifySignInOtp({
      email: "pm1@aic.test.invalid",
      code: pmOtp,
      userAgent: "Vitest",
      clientIp: "198.51.100.10",
    });
    expect(pmSession.ok).toBe(true);
    if (!pmSession.ok) return;

    // Two requests opening the page together must be given the same key.
    const [enroll, twin] = await Promise.all([
      beginMfaEnrollment(pmSession.user),
      beginMfaEnrollment(pmSession.user),
    ]);
    expect(twin.secretBase32).toBe(enroll.secretBase32);
    const totp = computeTotpCode(enroll.secretBase32!, fixedNow);

    const first = await verifyMfaForSession({
      user: pmSession.user,
      code: totp,
      clientIp: "198.51.100.10",
      nowMs: fixedNow,
    });
    expect(first.ok).toBe(true);

    // Replaying the exact same TOTP code MUST fail!
    const replay = await verifyMfaForSession({
      user: pmSession.user,
      code: totp,
      clientIp: "198.51.100.10",
      nowMs: fixedNow + 5_000,
    });
    expect(replay).toEqual({ ok: false, reason: "replayed" });

    // Next 30-second step succeeds.
    const nextTotp = computeTotpCode(enroll.secretBase32!, fixedNow + 30_000);
    const second = await verifyMfaForSession({
      user: pmSession.user,
      code: nextTotp,
      clientIp: "198.51.100.10",
      nowMs: fixedNow + 30_000,
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;

    // Sign in Admin, verify MFA, and reset PM1's second step.
    await requestSignInOtp("admin@aic.test.invalid", "198.51.100.20");
    const adminOtp = extractLatestOtp("admin@aic.test.invalid");
    const adminSession = await verifySignInOtp({
      email: "admin@aic.test.invalid",
      code: adminOtp,
      userAgent: "Vitest",
      clientIp: "198.51.100.20",
    });
    expect(adminSession.ok).toBe(true);
    if (!adminSession.ok) return;

    const adminEnroll = await beginMfaEnrollment(adminSession.user);
    const adminTotp = computeTotpCode(adminEnroll.secretBase32!, fixedNow);
    const adminMfa = await verifyMfaForSession({
      user: adminSession.user,
      code: adminTotp,
      clientIp: "198.51.100.20",
      nowMs: fixedNow,
    });
    expect(adminMfa.ok).toBe(true);
    if (!adminMfa.ok) return;

    const verifiedAdmin = await getCurrentSessionUser(adminMfa.rawToken);
    expect(verifiedAdmin?.mfaVerified).toBe(true);

    expect(await getCurrentSessionUser(second.rawToken)).not.toBeNull();
    const reset = await resetUserMfa({ adminUser: verifiedAdmin!, targetPersonId: IDS.pm1 });
    expect(reset.ok).toBe(true);
    if (reset.ok) {
      expect(reset.sessionsRevoked).toBeGreaterThanOrEqual(1);
    }

    // PM1's active session is now invalid immediately.
    expect(await getCurrentSessionUser(second.rawToken)).toBeNull();
  });

  it("rate-limits by hashed IP before sign-in without storing raw IP addresses", async () => {
    const rawIp = "203.0.113.250";
    // 100 requests allowed per IP in 15 min window: a cohort signs in from one hall.
    for (let i = 0; i < 100; i += 1) {
      const res = await requestSignInOtp(`nobody-${i}@aic.test.invalid`, rawIp);
      expect(res.ok).toBe(true);
    }
    const blocked = await requestSignInOtp("nobody-final@aic.test.invalid", rawIp);
    expect(blocked).toEqual({ ok: false, rateLimited: true });

    // A stranger who knows an email uses up their own five tries, not those of its owner.
    const ask = (ip: string) => requestSignInOtp("known@aic.test.invalid", ip);
    for (let i = 0; i < 5; i += 1) expect((await ask("203.0.113.252")).ok).toBe(true);
    expect((await ask("203.0.113.252")).ok).toBe(false);
    expect((await ask("203.0.113.253")).ok).toBe(true);

    // Invitation lookup IP limit: 100 opens allowed, 101st blocked.
    const rawInviteIp = "203.0.113.251";
    for (let i = 0; i < 100; i += 1) {
      await lookupInvitationByToken("x".repeat(32), rawInviteIp);
    }
    const blockedInvite = await lookupInvitationByToken("x".repeat(32), rawInviteIp);
    expect(blockedInvite.rateLimited).toBe(true);

    // Ensure ZERO raw IP strings appear anywhere in auth_rate_limits!
    const owner = new Client({ connectionString: ADMIN_URL });
    await owner.connect();
    try {
      const rawCheck = await owner.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM auth_rate_limits WHERE bucket_key LIKE $1 OR bucket_key LIKE $2`,
        [`%${rawIp}%`, `%${rawInviteIp}%`]
      );
      expect(rawCheck.rows[0]?.n).toBe(0);
    } finally {
      await owner.end();
    }
  });

  it("writes content-free audit log entries for sign ins, role changes, and record changes", async () => {
    const owner = new Client({ connectionString: ADMIN_URL });
    await owner.connect();
    try {
      // Trigger a record change with sensitive text marker.
      await owner.query("BEGIN");
      await owner.query("SELECT set_config('app.user_id', $1, true)", [IDS.admin]);
      await owner.query(
        `UPDATE startups SET synopsis = 'CONFIDENTIAL_SYNOPSIS_MARKER_987' WHERE id = $1`,
        [IDS.startup1]
      );
      await owner.query(`UPDATE profiles SET role = 'mentor' WHERE id = $1`, [IDS.founder2a]);
      await owner.query("COMMIT");

      const logs = await owner.query<{
        action: string;
        record_type: string;
        record_id: string | null;
      }>(`SELECT action, record_type, record_id FROM audit_log ORDER BY occurred_at DESC LIMIT 25`);

      const actions = logs.rows.map((r) => `${r.action}:${r.record_type}`);
      expect(actions).toContain("sign_in_otp:auth_sessions");
      expect(actions).toContain("mfa_reset:auth_mfa");
      expect(actions).toContain("record_updated:startups");
      expect(actions).toContain("role_changed:profiles");

      // Serialized audit table columns contain zero content marker strings.
      const dumped = JSON.stringify(logs.rows);
      expect(dumped).not.toContain("CONFIDENTIAL_SYNOPSIS_MARKER_987");
      expect(dumped).not.toContain("pm1@aic.test.invalid");
      expect(dumped).not.toContain("admin@aic.test.invalid");
    } finally {
      await owner.end();
    }
  });
});
