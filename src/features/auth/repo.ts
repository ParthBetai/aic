import type { PoolClient } from "pg";
import { queryOne, withAuthDb, withUserDb } from "@/lib/db";
import type { AppLocale } from "@/config/app";
import type { UserRole } from "@/features/auth/types";

export interface SessionRecordRow {
  session_id: string;
  person_id: string;
  full_name: string;
  role: UserRole;
  status: string;
  language: AppLocale;
  mfa_verified_at: Date | null;
  revoked_at: Date | null;
  expires_at: Date;
  mfa_enrolled_at: Date | null;
}

export interface ActiveSessionSummary {
  id: string;
  lastSeenAt: string;
  expiresAt: string;
  userAgentSummary: string;
  mfaVerified: boolean;
}

export interface AdminStaffSummary {
  id: string;
  fullName: string;
  role: UserRole;
}

export async function consumeRateLimit(
  client: PoolClient,
  bucketKey: string,
  limit: number,
  windowSeconds: number
): Promise<boolean> {
  const row = await queryOne<{ count: number; window_started_at: Date }>(
    client,
    `
    INSERT INTO auth_rate_limits (bucket_key, count, window_started_at)
    VALUES ($1, 1, now())
    ON CONFLICT (bucket_key) DO UPDATE
      SET count = CASE
            WHEN auth_rate_limits.window_started_at + make_interval(secs => $2) <= now() THEN 1
            ELSE auth_rate_limits.count + 1
          END,
          window_started_at = CASE
            WHEN auth_rate_limits.window_started_at + make_interval(secs => $2) <= now() THEN now()
            ELSE auth_rate_limits.window_started_at
          END
    RETURNING count, window_started_at
    `,
    [bucketKey, windowSeconds]
  );
  return (row?.count ?? 0) <= limit;
}

export async function writeAuditEvent(
  client: PoolClient,
  params: {
    actorId: string | null;
    action: string;
    recordType: string;
    recordId?: string | null;
  }
): Promise<void> {
  await client.query(
    `INSERT INTO audit_log (actor_id, action, record_type, record_id) VALUES ($1, $2, $3, $4)`,
    [params.actorId, params.action, params.recordType, params.recordId ?? null]
  );
}

export async function listOwnSessions(userId: string): Promise<ActiveSessionSummary[]> {
  return withUserDb(userId, async (client) => {
    const res = await client.query<{
      id: string;
      last_seen_at: Date;
      expires_at: Date;
      user_agent_summary: string;
      mfa_verified_at: Date | null;
    }>(
      `
      SELECT id, last_seen_at, expires_at, user_agent_summary, mfa_verified_at
      FROM auth_sessions
      WHERE person_id = $1
        AND revoked_at IS NULL
        AND expires_at > now()
      ORDER BY last_seen_at DESC
      `,
      [userId]
    );
    return res.rows.map((row) => ({
      id: row.id,
      lastSeenAt: row.last_seen_at.toISOString(),
      expiresAt: row.expires_at.toISOString(),
      userAgentSummary: row.user_agent_summary,
      mfaVerified: row.mfa_verified_at !== null,
    }));
  });
}

export async function revokeOwnSessionById(userId: string, sessionId: string): Promise<boolean> {
  return withUserDb(userId, async (client) => {
    const res = await client.query(
      `
      UPDATE auth_sessions
      SET revoked_at = now()
      WHERE id = $1
        AND person_id = $2
        AND revoked_at IS NULL
      `,
      [sessionId, userId]
    );
    return (res.rowCount ?? 0) > 0;
  });
}

export async function revokeAllOwnSessions(userId: string): Promise<number> {
  return withUserDb(userId, async (client) => {
    const res = await client.query(
      `
      UPDATE auth_sessions
      SET revoked_at = now()
      WHERE person_id = $1
        AND revoked_at IS NULL
      `,
      [userId]
    );
    await writeAuditEvent(client, {
      actorId: userId,
      action: "sign_out_everywhere",
      recordType: "auth_sessions",
      recordId: userId,
    });
    return res.rowCount ?? 0;
  });
}

export async function lookupSessionByTokenHash(tokenHash: string): Promise<SessionRecordRow | null> {
  return withAuthDb(async (client) => {
    return queryOne<SessionRecordRow>(
      client,
      `
      SELECT
        s.id AS session_id,
        s.person_id,
        p.full_name,
        p.role,
        p.status,
        p.language,
        s.mfa_verified_at,
        s.revoked_at,
        s.expires_at,
        m.enrolled_at AS mfa_enrolled_at
      FROM auth_sessions s
      JOIN profiles p ON p.id = s.person_id
      LEFT JOIN auth_mfa m ON m.person_id = s.person_id
      WHERE s.token_hash = $1
      `,
      [tokenHash]
    );
  });
}

export async function listMfaStaffForAdmin(adminUserId: string): Promise<AdminStaffSummary[]> {
  return withUserDb(adminUserId, async (client) => {
    const res = await client.query<{ id: string; full_name: string; role: UserRole }>(
      `
      SELECT id, full_name, role
      FROM profiles
      WHERE status = 'active'
        AND role IN ('admin', 'portfolio_manager')
      ORDER BY full_name ASC
      `
    );
    return res.rows.map((r) => ({ id: r.id, fullName: r.full_name, role: r.role }));
  });
}
