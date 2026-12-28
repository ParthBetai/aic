import QRCode from "qrcode";
import { getDictionary, resolveLocale } from "@/i18n";
import { fill } from "@/i18n/fill";
import { APP_CONFIG } from "@/config/app";
import {
  buildTotpUri,
  decryptSecret,
  encryptSecret,
  generateNumericOtp,
  generateOpaqueToken,
  generateRecoveryCodes,
  generateTotpSecret,
  hmacSha256Hex,
  normalizeEmail,
  sha256Hex,
  timingSafeEqualHex,
  verifyTotpCodeWithStep,
} from "@/lib/crypto";
import { queryOne, withAuthDb, withUserDb } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { getServerEnv } from "@/lib/env";
import { readSessionCookie } from "@/features/auth/cookies";
import {
  consumeRateLimit,
  lookupSessionByTokenHash,
  writeAuditEvent,
} from "@/features/auth/repo";
import {
  buildHashedIpBucket,
  computeNextIdleExpiry,
  computeOtpExpiry,
  isOtpUsable,
  isSessionActive,
  roleRequiresMfa,
  summarizeUserAgent,
} from "@/features/auth/rules";
import type { SessionUser, UserRole } from "@/features/auth/types";

const WINDOW_SECONDS = 15 * 60;
/** A whole cohort can share one address in AIC's hall. The limits per email and per code are what stop guessing. */
const PER_ADDRESS = 100;
/** For one email from one address, so that a stranger who knows it cannot use up its owner's tries. */
const CODES_SENT = 5;
const CODES_TRIED = 10;
const PER_EMAIL_IN_ALL = 30;

/** deliver: the page answers before the email goes out, or the wait and a failure would show which emails have an account. */
export async function requestSignInOtp(
  emailInput: string,
  clientIp = "direct-unproxied",
  deliver: (send: () => Promise<unknown>, code: string) => unknown = (send) => send()
): Promise<{ ok: true } | { ok: false; rateLimited: true }> {
  const env = getServerEnv();
  const emailNormalized = normalizeEmail(emailInput);
  const emailHash = hmacSha256Hex(`email:${emailNormalized}`, env.AUTH_SECRET);
  const ipBucket = buildHashedIpBucket("otp_req_ip", clientIp, env.AUTH_SECRET);

  const allowed = await withAuthDb(async (client) => {
    const ipOk = await consumeRateLimit(client, ipBucket, PER_ADDRESS, WINDOW_SECONDS);
    if (!ipOk) return { rateLimited: true as const };
    const mine = buildHashedIpBucket(`otp_req:${emailHash}`, clientIp, env.AUTH_SECRET);
    const withinLimit =
      (await consumeRateLimit(client, mine, CODES_SENT, WINDOW_SECONDS)) &&
      (await consumeRateLimit(client, `otp_req:${emailHash}`, PER_EMAIL_IN_ALL, WINDOW_SECONDS));
    if (!withinLimit) return { rateLimited: true as const };

    const account = await queryOne<{ id: string; email: string; language: string }>(
      client,
      `
      SELECT p.id, ce.email, p.language
      FROM contact_emails ce
      JOIN profiles p ON p.id = ce.person_id
      WHERE ce.email_normalized = $1
        AND p.status = 'active'
      `,
      [emailNormalized]
    );

    if (!account) {
      return { rateLimited: false as const, sendPayload: null };
    }

    const code = generateNumericOtp(6);
    const codeHash = hmacSha256Hex(`${emailNormalized}:${code}`, env.AUTH_SECRET);
    const expiresAt = computeOtpExpiry();

    await client.query(
      `UPDATE auth_otp_codes SET consumed_at = now() WHERE email_normalized = $1 AND consumed_at IS NULL`,
      [emailNormalized]
    );
    await client.query(
      `INSERT INTO auth_otp_codes (email_normalized, code_hash, expires_at) VALUES ($1, $2, $3)`,
      [emailNormalized, codeHash, expiresAt]
    );

    return {
      rateLimited: false as const,
      sendPayload: {
        to: account.email,
        code,
        language: account.language === "hi" ? "hi" : "en",
      },
    };
  });

  if (allowed.rateLimited) {
    return { ok: false, rateLimited: true };
  }

  if (allowed.sendPayload) {
    const text = getDictionary(resolveLocale(allowed.sendPayload.language)).emails;
    const values = { app: APP_CONFIG.productName, code: allowed.sendPayload.code, n: APP_CONFIG.otpExpiryMinutes };
    const { to, code } = allowed.sendPayload;
    await deliver(() => sendEmail({ to, subject: fill(text.codeSubject, values), text: fill(text.codeBody, values) }), code);
  }

  return { ok: true };
}

export async function verifySignInOtp(params: {
  email: string;
  code: string;
  userAgent: string | null;
  clientIp?: string;
}): Promise<
  | { ok: true; rawToken: string; user: SessionUser }
  | { ok: false; reason: "invalid" | "rate_limited" }
> {
  const env = getServerEnv();
  const emailNormalized = normalizeEmail(params.email);
  const emailHash = hmacSha256Hex(`email:${emailNormalized}`, env.AUTH_SECRET);
  const ipBucket = buildHashedIpBucket(
    "otp_ver_ip",
    params.clientIp ?? "direct-unproxied",
    env.AUTH_SECRET
  );

  return withAuthDb(async (client) => {
    const ipOk = await consumeRateLimit(client, ipBucket, PER_ADDRESS, WINDOW_SECONDS);
    if (!ipOk) {
      return { ok: false as const, reason: "rate_limited" as const };
    }

    const mine = buildHashedIpBucket(`otp_ver:${emailHash}`, params.clientIp ?? "direct-unproxied", env.AUTH_SECRET);
    const withinLimit =
      (await consumeRateLimit(client, mine, CODES_TRIED, WINDOW_SECONDS)) &&
      (await consumeRateLimit(client, `otp_ver:${emailHash}`, PER_EMAIL_IN_ALL, WINDOW_SECONDS));
    if (!withinLimit) {
      return { ok: false as const, reason: "rate_limited" as const };
    }

    const otpRow = await queryOne<{
      id: string;
      code_hash: string;
      attempts: number;
      expires_at: Date;
      consumed_at: Date | null;
    }>(
      client,
      `
      SELECT id, code_hash, attempts, expires_at, consumed_at
      FROM auth_otp_codes
      WHERE email_normalized = $1
      ORDER BY created_at DESC
      LIMIT 1
      FOR UPDATE
      `,
      [emailNormalized]
    );

    if (
      !otpRow ||
      !isOtpUsable({
        attempts: otpRow.attempts,
        consumedAt: otpRow.consumed_at,
        expiresAt: otpRow.expires_at,
      })
    ) {
      return { ok: false as const, reason: "invalid" as const };
    }

    const expectedHash = hmacSha256Hex(`${emailNormalized}:${params.code.trim()}`, env.AUTH_SECRET);
    if (!timingSafeEqualHex(otpRow.code_hash, expectedHash)) {
      await client.query(`UPDATE auth_otp_codes SET attempts = attempts + 1 WHERE id = $1`, [otpRow.id]);
      return { ok: false as const, reason: "invalid" as const };
    }

    await client.query(`UPDATE auth_otp_codes SET consumed_at = now() WHERE id = $1`, [otpRow.id]);

    const account = await queryOne<{
      id: string;
      full_name: string;
      role: UserRole;
      language: "en" | "hi";
    }>(
      client,
      `
      SELECT p.id, p.full_name, p.role, p.language
      FROM contact_emails ce
      JOIN profiles p ON p.id = ce.person_id
      WHERE ce.email_normalized = $1
        AND p.status = 'active'
      `,
      [emailNormalized]
    );

    if (!account) {
      return { ok: false as const, reason: "invalid" as const };
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = computeNextIdleExpiry();
    const sessionRow = await queryOne<{ id: string }>(
      client,
      `
      INSERT INTO auth_sessions (person_id, token_hash, expires_at, user_agent_summary)
      VALUES ($1, $2, $3, $4)
      RETURNING id
      `,
      [account.id, tokenHash, expiresAt, summarizeUserAgent(params.userAgent)]
    );

    if (!sessionRow) {
      throw new Error("Failed to create session record.");
    }

    await writeAuditEvent(client, {
      actorId: account.id,
      action: "sign_in_otp",
      recordType: "auth_sessions",
      recordId: sessionRow.id,
    });

    const mfaRequired = roleRequiresMfa(account.role);
    return {
      ok: true as const,
      rawToken,
      user: {
        id: account.id,
        sessionId: sessionRow.id,
        fullName: account.full_name,
        role: account.role,
        language: account.language,
        mfaVerified: false,
        mfaRequired,
      },
    };
  });
}

/** keepAlive is false for checks the page makes by itself, which must not count as use. */
export async function getCurrentSessionUser(
  rawTokenOverride?: string | null,
  keepAlive = true
): Promise<SessionUser | null> {
  const rawToken = rawTokenOverride !== undefined ? rawTokenOverride : await readSessionCookie();
  if (!rawToken) return null;
  const tokenHash = sha256Hex(rawToken);
  const record = await lookupSessionByTokenHash(tokenHash);
  if (!record) return null;

  if (
    !isSessionActive({
      revokedAt: record.revoked_at,
      expiresAt: record.expires_at,
      profileStatus: record.status,
    })
  ) {
    return null;
  }

  if (keepAlive) {
    await withAuthDb(async (client) => {
      await client.query(
        `UPDATE auth_sessions SET last_seen_at = now(), expires_at = LEAST($1, created_at + $3 * INTERVAL '1 day') WHERE id = $2`,
        [computeNextIdleExpiry(), record.session_id, APP_CONFIG.sessionMaxDays]
      );
    });
  }

  const mfaRequired = roleRequiresMfa(record.role);
  return {
    id: record.person_id,
    sessionId: record.session_id,
    fullName: record.full_name,
    role: record.role,
    language: record.language === "hi" ? "hi" : "en",
    mfaVerified: record.mfa_verified_at !== null,
    mfaRequired,
  };
}

export async function beginMfaEnrollment(user: SessionUser): Promise<{
  alreadyEnrolled: boolean;
  secretBase32?: string;
  qrDataUrl?: string;
}> {
  const env = getServerEnv();
  return withAuthDb(async (client) => {
    const existing = await queryOne<{
      secret_encrypted: string;
      enrolled_at: Date | null;
    }>(client, `SELECT secret_encrypted, enrolled_at FROM auth_mfa WHERE person_id = $1`, [user.id]);

    if (existing?.enrolled_at) {
      return { alreadyEnrolled: true as const };
    }

    const emailRow = await queryOne<{ email: string }>(
      client,
      `SELECT email FROM contact_emails WHERE person_id = $1`,
      [user.id]
    );
    const label = emailRow?.email ?? user.id;

    // Two requests can open this page at once; both must end up showing the one stored key.
    const stored =
      existing ??
      (await queryOne<{ secret_encrypted: string }>(
        client,
        `INSERT INTO auth_mfa (person_id, secret_encrypted) VALUES ($1, $2)
         ON CONFLICT (person_id) DO UPDATE SET person_id = EXCLUDED.person_id
         RETURNING secret_encrypted`,
        [user.id, encryptSecret(generateTotpSecret(), env.MFA_ENCRYPTION_KEY)]
      ));
    if (!stored) throw new Error("Failed to store the second step key.");
    const secretBase32 = decryptSecret(stored.secret_encrypted, env.MFA_ENCRYPTION_KEY);

    const uri = buildTotpUri({
      issuer: APP_CONFIG.productName,
      label,
      secretBase32,
    });
    const qrDataUrl = await QRCode.toDataURL(uri, { margin: 1, width: 200 });
    return { alreadyEnrolled: false as const, secretBase32, qrDataUrl };
  });
}

export async function verifyMfaForSession(params: {
  user: SessionUser;
  code: string;
  clientIp?: string;
  nowMs?: number;
}): Promise<
  | { ok: true; rawToken: string; recoveryCodesShownOnce?: string[] }
  | { ok: false; reason: "invalid" | "rate_limited" | "not_started" | "replayed" }
> {
  const env = getServerEnv();
  const ipBucket = buildHashedIpBucket(
    "mfa_ver_ip",
    params.clientIp ?? "direct-unproxied",
    env.AUTH_SECRET
  );

  return withAuthDb(async (client) => {
    const ipOk = await consumeRateLimit(client, ipBucket, PER_ADDRESS, WINDOW_SECONDS);
    if (!ipOk) {
      return { ok: false as const, reason: "rate_limited" as const };
    }

    const withinLimit = await consumeRateLimit(client, `mfa:${params.user.id}`, 8, WINDOW_SECONDS);
    if (!withinLimit) {
      return { ok: false as const, reason: "rate_limited" as const };
    }

    const mfaRow = await queryOne<{
      secret_encrypted: string;
      recovery_code_hashes: string[];
      enrolled_at: Date | null;
      last_used_totp_step: string | null;
    }>(
      client,
      `
      SELECT secret_encrypted, recovery_code_hashes, enrolled_at, last_used_totp_step
      FROM auth_mfa
      WHERE person_id = $1
      FOR UPDATE
      `,
      [params.user.id]
    );
    if (!mfaRow) {
      return { ok: false as const, reason: "not_started" as const };
    }

    const normalized = params.code.trim().toUpperCase();
    const secretBase32 = decryptSecret(mfaRow.secret_encrypted, env.MFA_ENCRYPTION_KEY);

    const totpCheck = verifyTotpCodeWithStep(secretBase32, normalized, params.nowMs);
    let matched = false;
    let matchedStep: bigint | null = null;

    if (totpCheck.valid) {
      const lastStep = mfaRow.last_used_totp_step !== null ? BigInt(mfaRow.last_used_totp_step) : null;
      if (lastStep !== null && totpCheck.matchedStep <= lastStep) {
        return { ok: false as const, reason: "replayed" as const };
      }
      matched = true;
      matchedStep = totpCheck.matchedStep;
    } else if (mfaRow.enrolled_at !== null) {
      const candidateHash = hmacSha256Hex(normalized, env.AUTH_SECRET);
      const matchIndex = mfaRow.recovery_code_hashes.findIndex((h) =>
        timingSafeEqualHex(h, candidateHash)
      );
      if (matchIndex !== -1) {
        matched = true;
        const updatedRecoveryHashes = mfaRow.recovery_code_hashes.filter((_, idx) => idx !== matchIndex);
        await client.query(`UPDATE auth_mfa SET recovery_code_hashes = $1 WHERE person_id = $2`, [
          updatedRecoveryHashes,
          params.user.id,
        ]);
      }
    }

    if (!matched) {
      return { ok: false as const, reason: "invalid" as const };
    }

    let recoveryCodesShownOnce: string[] | undefined;
    if (mfaRow.enrolled_at === null) {
      const freshCodes = generateRecoveryCodes(8);
      const hashed = freshCodes.map((c) => hmacSha256Hex(c.toUpperCase(), env.AUTH_SECRET));
      await client.query(
        `UPDATE auth_mfa SET enrolled_at = now(), recovery_code_hashes = $1, last_used_totp_step = $2 WHERE person_id = $3`,
        [hashed, matchedStep !== null ? matchedStep.toString() : null, params.user.id]
      );
      recoveryCodesShownOnce = freshCodes;
    } else if (matchedStep !== null) {
      await client.query(`UPDATE auth_mfa SET last_used_totp_step = $1 WHERE person_id = $2`, [
        matchedStep.toString(),
        params.user.id,
      ]);
    }

    // A new key, so one copied before the second step is worth nothing after it.
    const rawToken = generateOpaqueToken(32);
    await client.query(`UPDATE auth_sessions SET mfa_verified_at = now(), token_hash = $2 WHERE id = $1`, [
      params.user.sessionId,
      sha256Hex(rawToken),
    ]);
    await writeAuditEvent(client, {
      actorId: params.user.id,
      action: mfaRow.enrolled_at === null ? "mfa_enrolled" : "mfa_verified",
      recordType: "auth_sessions",
      recordId: params.user.sessionId,
    });

    return recoveryCodesShownOnce
      ? { ok: true as const, rawToken, recoveryCodesShownOnce }
      : { ok: true as const, rawToken };
  });
}

export async function resetUserMfa(params: {
  adminUser: SessionUser;
  targetPersonId: string;
}): Promise<{ ok: true; sessionsRevoked: number } | { ok: false; reason: "forbidden" | "not_found" }> {
  if (params.adminUser.role !== "admin" || !params.adminUser.mfaVerified) {
    return { ok: false, reason: "forbidden" };
  }

  // Verify admin role and revoke target sessions strictly via aic_app RLS first.
  const revokedResult = await withUserDb(params.adminUser.id, async (client) => {
    const target = await queryOne<{ id: string }>(
      client,
      `SELECT id FROM profiles WHERE id = $1`,
      [params.targetPersonId]
    );
    if (!target) {
      return { found: false as const, count: 0 };
    }
    const res = await client.query(
      `UPDATE auth_sessions SET revoked_at = now() WHERE person_id = $1 AND revoked_at IS NULL`,
      [params.targetPersonId]
    );
    return { found: true as const, count: res.rowCount ?? 0 };
  });

  if (!revokedResult.found) {
    return { ok: false, reason: "not_found" };
  }

  await withAuthDb(async (client) => {
    await client.query(`DELETE FROM auth_mfa WHERE person_id = $1`, [params.targetPersonId]);
    await writeAuditEvent(client, {
      actorId: params.adminUser.id,
      action: "mfa_reset",
      recordType: "auth_mfa",
      recordId: params.targetPersonId,
    });
  });

  return { ok: true, sessionsRevoked: revokedResult.count };
}

export async function revokeCurrentSession(rawToken: string): Promise<void> {
  const tokenHash = sha256Hex(rawToken);
  await withAuthDb(async (client) => {
    const row = await queryOne<{ id: string; person_id: string }>(
      client,
      `UPDATE auth_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL RETURNING id, person_id`,
      [tokenHash]
    );
    if (row) {
      await writeAuditEvent(client, {
        actorId: row.person_id,
        action: "sign_out",
        recordType: "auth_sessions",
        recordId: row.id,
      });
    }
  });
}

/** Null when the email could not be sent. */
export async function createInvitation(params: {
  adminUserId: string;
  email: string;
  role: UserRole;
  startupId?: string | undefined;
}): Promise<{ id: string; joinUrl: string } | null> {
  const env = getServerEnv();
  const emailNormalized = normalizeEmail(params.email);
  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + APP_CONFIG.invitationExpiryDays * 24 * 60 * 60 * 1000);

  const created = await withAuthDb(async (client) => {
    const row = await queryOne<{ id: string }>(
      client,
      `
      INSERT INTO invitations (email_normalized, token_hash, role, startup_id, expires_at, invited_by)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id
      `,
      [emailNormalized, tokenHash, params.role, params.startupId ?? null, expiresAt, params.adminUserId]
    );
    if (!row) throw new Error("Failed to insert invitation.");
    await writeAuditEvent(client, {
      actorId: params.adminUserId,
      action: "invitation_created",
      recordType: "invitations",
      recordId: row.id,
    });
    return row;
  });

  const both = APP_CONFIG.supportedLocales.map((locale) => getDictionary(locale).emails);
  const values = { app: APP_CONFIG.productName, n: APP_CONFIG.invitationExpiryDays };
  const joinUrl = `${env.APP_ORIGIN}/join?token=${encodeURIComponent(rawToken)}`;
  const sent = await sendEmail({
    to: emailNormalized,
    // Nobody knows yet which language this person reads.
    subject: both.map((text) => fill(text.joinSubject, values)).join(" / "),
    text: [...both.map((text) => fill(text.joinBody, values)), joinUrl].join("\n\n"),
  }).then(() => true, () => false);
  // Only the newest link they have may work: an earlier one could carry the wrong role. One that never left goes instead.
  await withAuthDb((client) =>
    client.query(
      `UPDATE invitations SET revoked_at = now()
       WHERE email_normalized = $1 AND accepted_at IS NULL AND revoked_at IS NULL
         AND ${sent ? "created_at < (SELECT i.created_at FROM invitations i WHERE i.id = $2)" : "id = $2"}`,
      [emailNormalized, created.id]
    )
  );
  return sent ? { id: created.id, joinUrl } : null;
}

export async function lookupInvitationByToken(
  rawToken: string,
  clientIp = "direct-unproxied"
): Promise<{
  valid: boolean;
  rateLimited?: boolean;
  role?: UserRole;
  noticeVersion?: string;
  noticeBodyEn?: string;
  noticeBodyHi?: string;
}> {
  const env = getServerEnv();
  const tokenHash = sha256Hex(rawToken.trim());
  const ipBucket = buildHashedIpBucket("invite_open_ip", clientIp, env.AUTH_SECRET);

  return withAuthDb(async (client) => {
    const ipOk = await consumeRateLimit(client, ipBucket, PER_ADDRESS, WINDOW_SECONDS);
    if (!ipOk) {
      return { valid: false, rateLimited: true };
    }

    const inv = await queryOne<{
      id: string;
      role: UserRole;
      expires_at: Date;
      accepted_at: Date | null;
      revoked_at: Date | null;
    }>(
      client,
      `SELECT id, role, expires_at, accepted_at, revoked_at FROM invitations WHERE token_hash = $1`,
      [tokenHash]
    );

    if (!inv || inv.accepted_at || inv.revoked_at || inv.expires_at.getTime() <= Date.now()) {
      return { valid: false };
    }

    const notices = await client.query<{ version: string; language: string; body: string }>(
      `
      SELECT version, language, body
      FROM notices
      ORDER BY published_at DESC
      LIMIT 4
      `
    );
    const enNotice = notices.rows.find((n) => n.language === "en");
    const hiNotice = notices.rows.find((n) => n.language === "hi");

    return {
      valid: true,
      role: inv.role,
      noticeVersion: enNotice?.version ?? "1.0-draft",
      noticeBodyEn: enNotice?.body ?? "[AIC privacy notice placeholder]",
      noticeBodyHi: hiNotice?.body ?? "[AIC privacy notice placeholder]",
    };
  });
}

export async function acceptInvitation(params: {
  token: string;
  fullName: string;
  language: "en" | "hi";
  adultConfirmed: boolean;
  consentPhoneReminders: boolean;
  consentSpeechToText: boolean;
  /** The version on their screen. A newer one may have been published since. */
  noticeVersion?: string | undefined;
  phone?: string | undefined;
  userAgent: string | null;
  clientIp?: string;
}): Promise<
  | { ok: true; rawToken: string; user: SessionUser }
  | { ok: false; reason: "invalid_invite" | "adult_required" | "email_exists" | "rate_limited" }
> {
  if (!params.adultConfirmed) {
    return { ok: false, reason: "adult_required" };
  }

  const env = getServerEnv();
  const ipBucket = buildHashedIpBucket(
    "invite_accept_ip",
    params.clientIp ?? "direct-unproxied",
    env.AUTH_SECRET
  );
  const tokenHash = sha256Hex(params.token.trim());

  return withAuthDb(async (client) => {
    const ipOk = await consumeRateLimit(client, ipBucket, PER_ADDRESS, WINDOW_SECONDS);
    if (!ipOk) {
      return { ok: false as const, reason: "rate_limited" as const };
    }

    const inv = await queryOne<{
      id: string;
      email_normalized: string;
      role: UserRole;
      startup_id: string | null;
      expires_at: Date;
      accepted_at: Date | null;
      revoked_at: Date | null;
    }>(
      client,
      `
      SELECT id, email_normalized, role, startup_id, expires_at, accepted_at, revoked_at
      FROM invitations
      WHERE token_hash = $1
      FOR UPDATE
      `,
      [tokenHash]
    );

    if (!inv || inv.accepted_at || inv.revoked_at || inv.expires_at.getTime() <= Date.now()) {
      return { ok: false as const, reason: "invalid_invite" as const };
    }

    const existingEmail = await queryOne<{ id: string }>(
      client,
      `SELECT id FROM contact_emails WHERE email_normalized = $1`,
      [inv.email_normalized]
    );
    if (existingEmail) {
      return { ok: false as const, reason: "email_exists" as const };
    }

    const latestNotice = await queryOne<{ version: string }>(
      client,
      `SELECT version FROM notices ORDER BY version = $1 DESC, published_at DESC LIMIT 1`,
      [params.noticeVersion ?? ""]
    );
    const noticeVersion = latestNotice?.version ?? "1.0-draft";

    const profile = await queryOne<{ id: string }>(
      client,
      `
      INSERT INTO profiles (full_name, role, status, language, adult_confirmed_at, accepted_notice_version)
      VALUES ($1, $2, 'active', $3, now(), $4)
      RETURNING id
      `,
      [params.fullName.trim(), inv.role, params.language, noticeVersion]
    );
    if (!profile) throw new Error("Failed to create profile.");

    await client.query(
      `INSERT INTO contact_emails (person_id, email, email_normalized) VALUES ($1, $2, $2)`,
      [profile.id, inv.email_normalized]
    );

    if (params.phone && params.phone.trim().length > 0) {
      await client.query(`INSERT INTO contact_phones (person_id, phone) VALUES ($1, $2)`, [
        profile.id,
        params.phone.trim(),
      ]);
    }

    await client.query(
      `INSERT INTO consents (person_id, purpose, notice_version, choice) VALUES ($1, 'phone_reminders', $2, $3), ($1, 'speech_to_text', $2, $4)`,
      [
        profile.id,
        noticeVersion,
        params.consentPhoneReminders ? "granted" : "withdrawn",
        params.consentSpeechToText ? "granted" : "withdrawn",
      ]
    );

    if (inv.startup_id && inv.role === "founder") {
      await client.query(
        `INSERT INTO startup_members (startup_id, founder_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [inv.startup_id, profile.id]
      );
    }

    await client.query(`UPDATE invitations SET accepted_at = now() WHERE id = $1`, [inv.id]);

    const rawSessionToken = generateOpaqueToken(32);
    const sessionHash = sha256Hex(rawSessionToken);
    const sessionRow = await queryOne<{ id: string }>(
      client,
      `
      INSERT INTO auth_sessions (person_id, token_hash, expires_at, user_agent_summary)
      VALUES ($1, $2, $3, $4)
      RETURNING id
      `,
      [profile.id, sessionHash, computeNextIdleExpiry(), summarizeUserAgent(params.userAgent)]
    );
    if (!sessionRow) throw new Error("Failed to create session.");

    await writeAuditEvent(client, {
      actorId: profile.id,
      action: "invitation_accepted",
      recordType: "invitations",
      recordId: inv.id,
    });

    const mfaRequired = roleRequiresMfa(inv.role);
    return {
      ok: true as const,
      rawToken: rawSessionToken,
      user: {
        id: profile.id,
        sessionId: sessionRow.id,
        fullName: params.fullName.trim(),
        role: inv.role,
        language: params.language,
        mfaVerified: false,
        mfaRequired,
      },
    };
  });
}
