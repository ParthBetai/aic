import { describe, expect, it } from "vitest";
import { Client } from "pg";

const ADMIN_URL =
  process.env.DATABASE_ADMIN_URL ??
  "postgres://aic_owner:local_dev_owner_change_me@127.0.0.1:5432/aic_workspace";
const APP_URL =
  process.env.DATABASE_URL ??
  "postgres://aic_app:local_dev_app_change_me@127.0.0.1:5432/aic_workspace";

const ACTORS = ["signed_out", "founder", "mentor", "portfolio_manager", "admin"] as const;
type Actor = (typeof ACTORS)[number];
const ACTIONS = ["SELECT", "INSERT", "UPDATE", "DELETE"] as const;
type Action = (typeof ACTIONS)[number];

const IDS = {
  admin: "10000000-0000-4000-8000-000000000001",
  pm1: "10000000-0000-4000-8000-000000000002",
  pm2: "10000000-0000-4000-8000-000000000003",
  mentorAnchorA: "10000000-0000-4000-8000-000000000011",
  mentorSpec: "10000000-0000-4000-8000-000000000013",
  mentorOld: "10000000-0000-4000-8000-000000000015",
  founder1a: "10000000-0000-4000-8000-000000000021",
  founder2a: "10000000-0000-4000-8000-000000000023",
  cohort1: "20000000-0000-4000-8000-000000000001",
  startup1: "30000000-0000-4000-8000-000000000001",
  startup3: "30000000-0000-4000-8000-000000000003",
  assignA1: "50000000-0000-4000-8000-000000000001",
  assignSpecInv: "50000000-0000-4000-8000-000000000007",
  sesHeld: "60000000-0000-4000-8000-000000000001",
  sesMissed: "60000000-0000-4000-8000-000000000002",
  sesOver: "60000000-0000-4000-8000-000000000005",
  sesFut: "60000000-0000-4000-8000-000000000006",
  sr1: "40000000-0000-4000-8000-000000000001",
  actionF1a: "62000000-0000-4000-8000-000000000001",
  noteHeld: "61000000-0000-4000-8000-000000000001",
  noticeEn: "90000000-0000-4000-8000-000000000001",
  consentF1a: "91000000-0000-4000-8000-000000000001",
  dataReqF1a: "92000000-0000-4000-8000-000000000001",
  auditSeed: "93000000-0000-4000-8000-000000000001",
  stageHist1: "31000000-0000-4000-8000-000000000001",
  availA1: "51000000-0000-4000-8000-000000000001",
};

const ACTOR_USER_ID: Record<Actor, string | null> = {
  signed_out: null,
  founder: IDS.founder1a,
  mentor: IDS.mentorAnchorA,
  portfolio_manager: IDS.pm1,
  admin: IDS.admin,
};

interface TableCheckSpec {
  table: string;
  // Expected permissions taken directly from Section 4 of the build prompt (+ Part B clarifications).
  expect: Record<Actor, Record<Action, boolean>>;
  selectSql: (actor: Actor) => string;
  insertSql: (actor: Actor, uid: string) => { sql: string; params: unknown[] };
  updateSql: (actor: Actor, uid: string) => { sql: string; params: unknown[] };
  deleteSql: (actor: Actor, uid: string) => { sql: string; params: unknown[] };
}

const ALL_DENY: Record<Action, boolean> = {
  SELECT: false,
  INSERT: false,
  UPDATE: false,
  DELETE: false,
};

const READ_ONLY: Record<Action, boolean> = {
  SELECT: true,
  INSERT: false,
  UPDATE: false,
  DELETE: false,
};

const FULL_ACCESS: Record<Action, boolean> = {
  SELECT: true,
  INSERT: true,
  UPDATE: true,
  DELETE: true,
};

// Disposable row IDs seeded inside each test transaction (rolled back afterwards)
const FIX = {
  profile: "aaaa0000-0000-4000-8000-000000000001",
  profile2: "aaaa0000-0000-4000-8000-000000000031",
  email: "aaaa0000-0000-4000-8000-000000000002",
  phone: "aaaa0000-0000-4000-8000-000000000003",
  cohort: "aaaa0000-0000-4000-8000-000000000004",
  cohortDelete: "aaaa0000-0000-4000-8000-000000000032",
  startup: "aaaa0000-0000-4000-8000-000000000005",
  invitation: "aaaa0000-0000-4000-8000-000000000006",
  stageHist: "aaaa0000-0000-4000-8000-000000000007",
  finance: "aaaa0000-0000-4000-8000-000000000008",
  member: "aaaa0000-0000-4000-8000-000000000009",
  mentorProfile: "aaaa0000-0000-4000-8000-000000000010",
  mentorAvail: "aaaa0000-0000-4000-8000-000000000011",
  specReq: "aaaa0000-0000-4000-8000-000000000012",
  assignment: "aaaa0000-0000-4000-8000-000000000013",
  session: "aaaa0000-0000-4000-8000-000000000014",
  sesChange: "aaaa0000-0000-4000-8000-000000000015",
  sesNote: "aaaa0000-0000-4000-8000-000000000016",
  sesConflict: "aaaa0000-0000-4000-8000-000000000017",
  nextAction: "aaaa0000-0000-4000-8000-000000000018",
  reminder: "aaaa0000-0000-4000-8000-000000000019",
  reportNote: "aaaa0000-0000-4000-8000-000000000020",
  notice: "aaaa0000-0000-4000-8000-000000000021",
  consent: "aaaa0000-0000-4000-8000-000000000022",
  dataReq: "aaaa0000-0000-4000-8000-000000000023",
  retentionRule: "aaaa0000-0000-4000-8000-000000000024",
  retentionRun: "aaaa0000-0000-4000-8000-000000000025",
  authSession: "aaaa0000-0000-4000-8000-000000000026",
  authSessionMentor: "aaaa0000-0000-4000-8000-000000000027",
  authSessionPm: "aaaa0000-0000-4000-8000-000000000028",
  authSessionFounder: "aaaa0000-0000-4000-8000-000000000029",
  sesNoNote: "aaaa0000-0000-4000-8000-000000000030",
};

const MATRIX: ReadonlyArray<TableCheckSpec> = [
  // 1. schema_migrations (internal bookkeeping; admin read only)
  {
    table: "schema_migrations",
    expect: { signed_out: ALL_DENY, founder: ALL_DENY, mentor: ALL_DENY, portfolio_manager: ALL_DENY, admin: READ_ONLY },
    selectSql: () => `SELECT id FROM schema_migrations`,
    insertSql: () => ({ sql: `INSERT INTO schema_migrations (version) VALUES ('9999_matrix')`, params: [] }),
    updateSql: () => ({ sql: `UPDATE schema_migrations SET version = '9999_upd' WHERE version = '0001_initial'`, params: [] }),
    deleteSql: () => ({ sql: `DELETE FROM schema_migrations WHERE version = '0001_initial'`, params: [] }),
  },
  // 2. profiles (Section 4: Accounts and roles = admin invite/change/close; own data = view/change own)
  {
    table: "profiles",
    expect: {
      signed_out: ALL_DENY,
      founder: { SELECT: true, INSERT: false, UPDATE: true, DELETE: false },
      mentor: { SELECT: true, INSERT: false, UPDATE: true, DELETE: false },
      portfolio_manager: { SELECT: true, INSERT: false, UPDATE: true, DELETE: false },
      // An account is closed, never removed: the log would lose who did what.
      admin: { SELECT: true, INSERT: true, UPDATE: true, DELETE: false },
    },
    selectSql: (actor) => `SELECT id FROM profiles WHERE id = '${ACTOR_USER_ID[actor] ?? IDS.admin}'`,
    insertSql: () => ({
      sql: `INSERT INTO profiles (id, full_name, role, status, adult_confirmed_at) VALUES (gen_random_uuid(), 'Matrix User', 'founder', 'active', now())`,
      params: [],
    }),
    updateSql: (actor) => ({
      sql: `UPDATE profiles SET language = 'en' WHERE id = $1`,
      params: [ACTOR_USER_ID[actor] ?? IDS.founder2a],
    }),
    deleteSql: () => ({ sql: `DELETE FROM profiles WHERE id = $1`, params: [FIX.profile] }),
  },
  // 3. contact_emails (Part B #2: only admin and the person themselves can see; admin edits)
  {
    table: "contact_emails",
    expect: { signed_out: ALL_DENY, founder: READ_ONLY, mentor: READ_ONLY, portfolio_manager: READ_ONLY, admin: FULL_ACCESS },
    selectSql: (actor) => `SELECT id FROM contact_emails WHERE person_id = '${ACTOR_USER_ID[actor] ?? IDS.admin}'`,
    insertSql: () => ({
      sql: `INSERT INTO contact_emails (person_id, email, email_normalized) VALUES ($1, 'm@aic.test.invalid', 'm@aic.test.invalid')`,
      params: [FIX.profile2],
    }),
    updateSql: (actor) => ({
      sql: `UPDATE contact_emails SET email = 'upd@aic.test.invalid' WHERE person_id = $1`,
      params: [actor === "admin" ? FIX.profile : (ACTOR_USER_ID[actor] ?? IDS.admin)],
    }),
    deleteSql: () => ({ sql: `DELETE FROM contact_emails WHERE id = $1`, params: [FIX.email] }),
  },
  // 4. contact_phones (Section 4: admin view; PM managed with consent; mentor/founder view & edit own)
  {
    table: "contact_phones",
    expect: {
      signed_out: ALL_DENY,
      founder: FULL_ACCESS,
      mentor: FULL_ACCESS,
      portfolio_manager: FULL_ACCESS,
      admin: FULL_ACCESS,
    },
    selectSql: (actor) =>
      actor === "portfolio_manager" || actor === "admin"
        ? `SELECT id FROM contact_phones WHERE person_id = '${IDS.founder1a}'`
        : `SELECT id FROM contact_phones WHERE person_id = '${ACTOR_USER_ID[actor] ?? IDS.admin}'`,
    insertSql: (actor) => ({
      sql: `INSERT INTO contact_phones (person_id, phone) VALUES ($1, '+910000009999')`,
      params: [actor === "admin" ? FIX.profile2 : (ACTOR_USER_ID[actor] ?? FIX.profile2)],
    }),
    updateSql: (actor) => ({
      sql: `UPDATE contact_phones SET phone = '+910000008888' WHERE person_id = $1`,
      params: [actor === "admin" ? FIX.profile : (ACTOR_USER_ID[actor] ?? IDS.founder1a)],
    }),
    deleteSql: (actor) => ({
      sql: `DELETE FROM contact_phones WHERE ${actor === "admin" ? "id = $1" : "person_id = $1"}`,
      params: [actor === "admin" ? FIX.phone : (ACTOR_USER_ID[actor] ?? IDS.founder1a)],
    }),
  },
  // 5. cohorts (Section 4: admin edit; mentor view assigned; founder view own; PM views managed/all)
  {
    table: "cohorts",
    expect: { signed_out: ALL_DENY, founder: READ_ONLY, mentor: READ_ONLY, portfolio_manager: READ_ONLY, admin: FULL_ACCESS },
    selectSql: () => `SELECT id FROM cohorts WHERE id = '${IDS.cohort1}'`,
    insertSql: () => ({
      sql: `INSERT INTO cohorts (name, starts_on, ends_on) VALUES ('Matrix Cohort', '2027-01-01', '2027-06-30')`,
      params: [],
    }),
    updateSql: () => ({ sql: `UPDATE cohorts SET name = 'Updated Cohort' WHERE id = $1`, params: [FIX.cohort] }),
    deleteSql: () => ({ sql: `DELETE FROM cohorts WHERE id = $1`, params: [FIX.cohortDelete] }),
  },
  // 6. startups (Section 4: admin all; PM managed; mentor view assigned; founder view own & edit synopsis/product_status)
  {
    table: "startups",
    expect: {
      signed_out: ALL_DENY,
      founder: { SELECT: true, INSERT: false, UPDATE: true, DELETE: false },
      mentor: READ_ONLY,
      portfolio_manager: { SELECT: true, INSERT: false, UPDATE: true, DELETE: false },
      admin: FULL_ACCESS,
    },
    selectSql: () => `SELECT id FROM startups WHERE id = '${IDS.startup1}'`,
    insertSql: () => ({
      sql: `INSERT INTO startups (name, cohort_id, stage, vertical, product_status, portfolio_manager_id) VALUES ('New Co', $1, 'incubation', 'Emerging Tech', 'prototype', $2)`,
      params: [IDS.cohort1, IDS.pm1],
    }),
    updateSql: () => ({ sql: `UPDATE startups SET synopsis = 'Matrix synopsis' WHERE id = $1`, params: [IDS.startup1] }),
    deleteSql: () => ({ sql: `DELETE FROM startups WHERE id = $1`, params: [FIX.startup] }),
  },
  // 7. invitations (Section 4: Accounts and roles = admin only)
  {
    table: "invitations",
    expect: { signed_out: ALL_DENY, founder: ALL_DENY, mentor: ALL_DENY, portfolio_manager: ALL_DENY, admin: FULL_ACCESS },
    selectSql: () => `SELECT id FROM invitations WHERE id = '${FIX.invitation}'`,
    insertSql: () => ({
      sql: `INSERT INTO invitations (email_normalized, token_hash, role, expires_at, invited_by) VALUES ('inv@aic.test.invalid', 'matrix-hash-1', 'founder', now() + INTERVAL '7 days', $1)`,
      params: [IDS.admin],
    }),
    updateSql: () => ({ sql: `UPDATE invitations SET role = 'mentor' WHERE id = $1`, params: [FIX.invitation] }),
    deleteSql: () => ({ sql: `DELETE FROM invitations WHERE id = $1`, params: [FIX.invitation] }),
  },
  // 8. startup_stage_history (Section 4: PM/admin record stage changes; mentor/founder view)
  {
    table: "startup_stage_history",
    expect: {
      signed_out: ALL_DENY,
      founder: READ_ONLY,
      mentor: READ_ONLY,
      // Written by the database alone, so that nobody can add, change or remove what happened.
      portfolio_manager: READ_ONLY,
      admin: READ_ONLY,
    },
    selectSql: () => `SELECT id FROM startup_stage_history WHERE id = '${IDS.stageHist1}'`,
    insertSql: (actor) => ({
      sql: `INSERT INTO startup_stage_history (startup_id, from_stage, to_stage, changed_by) VALUES ($1, 'incubation', 'acceleration', $2)`,
      params: [IDS.startup1, ACTOR_USER_ID[actor] ?? IDS.admin],
    }),
    updateSql: () => ({ sql: `UPDATE startup_stage_history SET to_stage = 'incubation' WHERE id = $1`, params: [FIX.stageHist] }),
    deleteSql: () => ({ sql: `DELETE FROM startup_stage_history WHERE id = $1`, params: [FIX.stageHist] }),
  },
  // 9. startup_finances (Section 4: admin all; PM managed; anchor mentor view only; founder view/edit own)
  {
    table: "startup_finances",
    expect: {
      signed_out: ALL_DENY,
      founder: { SELECT: true, INSERT: true, UPDATE: true, DELETE: false },
      mentor: READ_ONLY, // anchor mentor A; specialist tested separately with 0 rows
      portfolio_manager: { SELECT: true, INSERT: true, UPDATE: true, DELETE: false },
      admin: FULL_ACCESS,
    },
    selectSql: () => `SELECT id FROM startup_finances WHERE startup_id = '${IDS.startup1}'`,
    insertSql: () => ({
      sql: `INSERT INTO startup_finances (startup_id, financial_year, annual_revenue_inr, external_funding_to_date_inr) VALUES ($1, '2027-28', 1000, 2000)`,
      params: [IDS.startup1],
    }),
    updateSql: () => ({ sql: `UPDATE startup_finances SET annual_revenue_inr = 1500000 WHERE startup_id = $1`, params: [IDS.startup1] }),
    deleteSql: () => ({ sql: `DELETE FROM startup_finances WHERE id = $1`, params: [FIX.finance] }),
  },
  // 10. startup_members (Section 4: admin assigns founders; PM/mentor/founder view startup team)
  {
    table: "startup_members",
    expect: { signed_out: ALL_DENY, founder: READ_ONLY, mentor: READ_ONLY, portfolio_manager: READ_ONLY, admin: FULL_ACCESS },
    selectSql: () => `SELECT id FROM startup_members WHERE startup_id = '${IDS.startup1}'`,
    insertSql: () => ({ sql: `INSERT INTO startup_members (startup_id, founder_id) VALUES ($1, $2)`, params: [IDS.startup1, IDS.founder2a] }),
    updateSql: () => ({ sql: `UPDATE startup_members SET startup_id = $1 WHERE id = $2`, params: [IDS.startup1, FIX.member] }),
    deleteSql: () => ({ sql: `DELETE FROM startup_members WHERE id = $1`, params: [FIX.member] }),
  },
  // 11. mentor_profiles (Section 4: admin all; PM view all; mentor view/edit own; founder view own mentors)
  {
    table: "mentor_profiles",
    expect: {
      signed_out: ALL_DENY,
      founder: READ_ONLY,
      mentor: { SELECT: true, INSERT: true, UPDATE: true, DELETE: false },
      portfolio_manager: READ_ONLY,
      admin: FULL_ACCESS,
    },
    selectSql: () => `SELECT id FROM mentor_profiles WHERE mentor_id = '${IDS.mentorAnchorA}'`,
    insertSql: (actor) => ({
      sql: `INSERT INTO mentor_profiles (mentor_id, headline) VALUES ($1, 'Matrix headline')`,
      params: [actor === "admin" ? FIX.profile2 : (ACTOR_USER_ID[actor] ?? FIX.profile2)],
    }),
    updateSql: (actor) => ({
      sql: `UPDATE mentor_profiles SET headline = 'Updated headline' WHERE mentor_id = $1`,
      params: [actor === "admin" ? FIX.profile : (ACTOR_USER_ID[actor] ?? IDS.mentorAnchorA)],
    }),
    deleteSql: () => ({ sql: `DELETE FROM mentor_profiles WHERE mentor_id = $1`, params: [FIX.profile] }),
  },
  // 12. mentor_availability (admin all; PM view; mentor manage own; founder none)
  {
    table: "mentor_availability",
    expect: {
      signed_out: ALL_DENY,
      founder: ALL_DENY,
      mentor: FULL_ACCESS,
      portfolio_manager: READ_ONLY,
      admin: FULL_ACCESS,
    },
    selectSql: () => `SELECT id FROM mentor_availability WHERE id = '${IDS.availA1}'`,
    insertSql: (actor) => ({
      sql: `INSERT INTO mentor_availability (mentor_id, kind, weekday, start_time, end_time) VALUES ($1, 'recurring', 1, '09:00', '10:00')`,
      params: [actor === "admin" ? IDS.mentorAnchorA : (ACTOR_USER_ID[actor] ?? IDS.mentorAnchorA)],
    }),
    updateSql: (actor) => ({
      sql: `UPDATE mentor_availability SET start_time = '09:30' WHERE id = $1`,
      params: [actor === "admin" ? FIX.mentorAvail : IDS.availA1],
    }),
    deleteSql: (actor) => ({
      sql: `DELETE FROM mentor_availability WHERE id = $1`,
      params: [actor === "admin" ? FIX.mentorAvail : IDS.availA1],
    }),
  },
  // 13. specialist_requests (Section 4: admin approve/decline; PM create/view/propose; mentor view invited; founder create/view/withdraw own)
  {
    table: "specialist_requests",
    expect: {
      signed_out: ALL_DENY,
      founder: { SELECT: true, INSERT: true, UPDATE: true, DELETE: false },
      mentor: ALL_DENY, // anchor mentor A is NOT invited to any specialist request; invited specialist tested separately
      portfolio_manager: { SELECT: true, INSERT: true, UPDATE: true, DELETE: false },
      admin: FULL_ACCESS,
    },
    selectSql: () => `SELECT id FROM specialist_requests WHERE id = '${IDS.sr1}'`,
    insertSql: (actor) => ({
      sql: `INSERT INTO specialist_requests (startup_id, need, requested_by, status) VALUES ($1, 'Need help with pricing', $2, 'submitted')`,
      params: [IDS.startup1, ACTOR_USER_ID[actor] ?? IDS.founder1a],
    }),
    updateSql: (actor) => ({
      sql:
        actor === "founder"
          ? `UPDATE specialist_requests SET status = 'withdrawn' WHERE id = $1`
          : actor === "portfolio_manager"
            ? `UPDATE specialist_requests SET status = 'mentor proposed', proposed_mentor_id = '${IDS.mentorSpec}' WHERE id = $1`
            : `UPDATE specialist_requests SET status = 'approved' WHERE id = $1`,
      // sr1 is accepted and running. Only an admin may still change that one.
      params: [actor === "admin" ? IDS.sr1 : FIX.specReq],
    }),
    deleteSql: () => ({ sql: `DELETE FROM specialist_requests WHERE id = $1`, params: [FIX.specReq] }),
  },
  // 14. mentor_assignments (Section 4: admin create/edit/end; PM/mentor/founder view; mentor accepts invited specialist)
  {
    table: "mentor_assignments",
    expect: { signed_out: ALL_DENY, founder: READ_ONLY, mentor: READ_ONLY, portfolio_manager: READ_ONLY, admin: FULL_ACCESS },
    selectSql: () => `SELECT id FROM mentor_assignments WHERE id = '${IDS.assignA1}'`,
    insertSql: () => ({
      sql: `INSERT INTO mentor_assignments (startup_id, mentor_id, kind, starts_on, ends_on, status) VALUES ($1, $2, 'specialist', '2027-01-01', '2027-02-01', 'active')`,
      params: [IDS.startup3, IDS.mentorAnchorA],
    }),
    updateSql: () => ({ sql: `UPDATE mentor_assignments SET status = 'ended' WHERE id = $1`, params: [FIX.assignment] }),
    deleteSql: () => ({ sql: `DELETE FROM mentor_assignments WHERE id = $1`, params: [FIX.assignment] }),
  },
  // 15. sessions (Section 4: admin all; PM create/edit managed; mentor view own & record status; founder view own)
  {
    table: "sessions",
    expect: {
      signed_out: ALL_DENY,
      founder: READ_ONLY,
      mentor: { SELECT: true, INSERT: false, UPDATE: true, DELETE: false },
      portfolio_manager: { SELECT: true, INSERT: true, UPDATE: true, DELETE: false },
      admin: FULL_ACCESS,
    },
    selectSql: () => `SELECT id FROM sessions WHERE id = '${IDS.sesHeld}'`,
    insertSql: (actor) => ({
      sql: `INSERT INTO sessions (assignment_id, title, starts_at, duration_minutes, mode, place_or_link, scheduled_by) VALUES ($1, 'Matrix Session', now() + INTERVAL '5 days', 60, 'online', 'https://meet.example.invalid/m', $2)`,
      params: [IDS.assignA1, ACTOR_USER_ID[actor] ?? IDS.pm1],
    }),
    updateSql: (actor) => ({
      sql:
        actor === "mentor"
          ? `UPDATE sessions SET status = 'held' WHERE id = $1`
          : `UPDATE sessions SET title = 'Matrix Updated' WHERE id = $1`,
      params: [actor === "mentor" ? IDS.sesMissed : IDS.sesFut],
    }),
    deleteSql: () => ({ sql: `DELETE FROM sessions WHERE id = $1`, params: [FIX.session] }),
  },
  // 16. session_changes (move history: everyone in the session views; the database writes)
  {
    table: "session_changes",
    expect: {
      signed_out: ALL_DENY,
      founder: READ_ONLY,
      mentor: READ_ONLY,
      // Written by the database alone, so that nobody can add, change or remove what happened.
      portfolio_manager: READ_ONLY,
      admin: READ_ONLY,
    },
    selectSql: () => `SELECT id FROM session_changes WHERE id = '${FIX.sesChange}'`,
    insertSql: (actor) => ({
      sql: `INSERT INTO session_changes (session_id, old_starts_at, new_starts_at, changed_by, reason) VALUES ($1, now(), now() + INTERVAL '1 day', $2, 'Moved')`,
      params: [IDS.sesFut, ACTOR_USER_ID[actor] ?? IDS.pm1],
    }),
    updateSql: () => ({ sql: `UPDATE session_changes SET reason = 'Edited' WHERE id = $1`, params: [FIX.sesChange] }),
    deleteSql: () => ({ sql: `DELETE FROM session_changes WHERE id = $1`, params: [FIX.sesChange] }),
  },
  // 17. session_notes (Section 4: admin/PM managed; mentor create/edit own; founder view own)
  {
    table: "session_notes",
    expect: {
      signed_out: ALL_DENY,
      founder: READ_ONLY,
      mentor: { SELECT: true, INSERT: true, UPDATE: true, DELETE: false },
      portfolio_manager: { SELECT: true, INSERT: true, UPDATE: true, DELETE: false },
      admin: FULL_ACCESS,
    },
    selectSql: () => `SELECT id FROM session_notes WHERE id = '${IDS.noteHeld}'`,
    insertSql: (actor) => ({
      sql: `INSERT INTO session_notes (session_id, body, author_id) VALUES ($1, 'Matrix note', $2)`,
      params: [FIX.sesNoNote, ACTOR_USER_ID[actor] ?? IDS.mentorAnchorA],
    }),
    updateSql: () => ({ sql: `UPDATE session_notes SET body = 'Edited matrix note' WHERE id = $1`, params: [IDS.noteHeld] }),
    deleteSql: () => ({ sql: `DELETE FROM session_notes WHERE id = $1`, params: [FIX.sesNote] }),
  },
  // 18. session_note_conflicts (mentor/PM/admin own sessions; founder none)
  {
    table: "session_note_conflicts",
    expect: {
      signed_out: ALL_DENY,
      founder: ALL_DENY,
      mentor: { SELECT: true, INSERT: true, UPDATE: true, DELETE: false },
      portfolio_manager: { SELECT: true, INSERT: true, UPDATE: true, DELETE: false },
      admin: FULL_ACCESS,
    },
    selectSql: () => `SELECT id FROM session_note_conflicts WHERE id = '${FIX.sesConflict}'`,
    insertSql: (actor) => ({
      sql: `INSERT INTO session_note_conflicts (session_id, body, author_id, base_version) VALUES ($1, 'Alt draft', $2, 1)`,
      params: [IDS.sesHeld, ACTOR_USER_ID[actor] ?? IDS.mentorAnchorA],
    }),
    updateSql: () => ({ sql: `UPDATE session_note_conflicts SET resolved_at = now() WHERE id = $1`, params: [FIX.sesConflict] }),
    deleteSql: () => ({ sql: `DELETE FROM session_note_conflicts WHERE id = $1`, params: [FIX.sesConflict] }),
  },
  // 19. next_actions (Section 4: admin/PM/mentor full for session; founder view own & mark own done)
  {
    table: "next_actions",
    expect: {
      signed_out: ALL_DENY,
      founder: { SELECT: true, INSERT: false, UPDATE: true, DELETE: false },
      mentor: FULL_ACCESS,
      portfolio_manager: FULL_ACCESS,
      admin: FULL_ACCESS,
    },
    selectSql: () => `SELECT id FROM next_actions WHERE id = '${IDS.actionF1a}'`,
    insertSql: () => ({
      sql: `INSERT INTO next_actions (session_id, action, owner_id, due_on) VALUES ($1, 'Do follow-up', $2, CURRENT_DATE + 3)`,
      params: [IDS.sesHeld, IDS.founder1a],
    }),
    updateSql: (actor) => ({
      sql:
        actor === "founder"
          ? `UPDATE next_actions SET done_at = now() WHERE id = $1`
          : `UPDATE next_actions SET action = 'Updated action' WHERE id = $1`,
      params: [actor === "founder" ? IDS.actionF1a : FIX.nextAction],
    }),
    deleteSql: () => ({ sql: `DELETE FROM next_actions WHERE id = $1`, params: [FIX.nextAction] }),
  },
  // 20. reminders (own read for recipient; admin manage)
  {
    table: "reminders",
    expect: { signed_out: ALL_DENY, founder: READ_ONLY, mentor: READ_ONLY, portfolio_manager: READ_ONLY, admin: FULL_ACCESS },
    selectSql: (actor) => `SELECT id FROM reminders WHERE recipient_id = '${ACTOR_USER_ID[actor] ?? IDS.admin}'`,
    insertSql: () => ({
      sql: `INSERT INTO reminders (session_id, recipient_id, kind) VALUES ($1, $2, 'matrix_rem')`,
      params: [IDS.sesOver, IDS.founder1a],
    }),
    updateSql: () => ({ sql: `UPDATE reminders SET kind = 'matrix_rem_upd' WHERE id = $1`, params: [FIX.reminder] }),
    deleteSql: () => ({ sql: `DELETE FROM reminders WHERE id = $1`, params: [FIX.reminder] }),
  },
  // 21. report_notes (Section 4: admin all; PM own scope; mentor/founder none)
  {
    table: "report_notes",
    expect: {
      signed_out: ALL_DENY,
      founder: ALL_DENY,
      mentor: ALL_DENY,
      portfolio_manager: { SELECT: true, INSERT: true, UPDATE: true, DELETE: false },
      admin: FULL_ACCESS,
    },
    selectSql: (actor) =>
      actor === "portfolio_manager"
        ? `SELECT id FROM report_notes WHERE scope = 'pm:${IDS.pm1}'`
        : `SELECT id FROM report_notes WHERE id = '${FIX.reportNote}'`,
    insertSql: (actor) => ({
      sql: `INSERT INTO report_notes (month, scope, body, author_id) VALUES ('2027-01-01', $1, 'Monthly note', $2)`,
      params: [actor === "portfolio_manager" ? `pm:${IDS.pm1}` : "global", ACTOR_USER_ID[actor] ?? IDS.admin],
    }),
    updateSql: (actor) => ({
      sql: `UPDATE report_notes SET body = 'Updated note' WHERE scope = $1`,
      params: [actor === "portfolio_manager" ? `pm:${IDS.pm1}` : "global"],
    }),
    deleteSql: () => ({ sql: `DELETE FROM report_notes WHERE id = $1`, params: [FIX.reportNote] }),
  },
  // 22. notices (public read; an admin adds versions; section 10: keep every version)
  {
    table: "notices",
    expect: { signed_out: READ_ONLY, founder: READ_ONLY, mentor: READ_ONLY, portfolio_manager: READ_ONLY, admin: { SELECT: true, INSERT: true, UPDATE: false, DELETE: false } },
    selectSql: () => `SELECT id FROM notices WHERE id = '${IDS.noticeEn}'`,
    insertSql: () => ({
      sql: `INSERT INTO notices (version, language, body, published_at) VALUES ('9.9-matrix', 'en', 'Draft', now())`,
      params: [],
    }),
    updateSql: () => ({ sql: `UPDATE notices SET body = 'Updated draft' WHERE id = $1`, params: [FIX.notice] }),
    deleteSql: () => ({ sql: `DELETE FROM notices WHERE id = $1`, params: [FIX.notice] }),
  },
  // 23. consents (Section 4: everyone, an admin too, changes only their own; an admin reads them to answer a data request)
  {
    table: "consents",
    expect: {
      signed_out: ALL_DENY,
      founder: { SELECT: true, INSERT: true, UPDATE: false, DELETE: false },
      mentor: { SELECT: true, INSERT: true, UPDATE: false, DELETE: false },
      portfolio_manager: { SELECT: true, INSERT: true, UPDATE: false, DELETE: false },
      admin: { SELECT: true, INSERT: true, UPDATE: false, DELETE: false },
    },
    selectSql: (actor) =>
      actor === "admin"
        ? `SELECT id FROM consents WHERE person_id = '${IDS.founder1a}'`
        : `SELECT id FROM consents WHERE person_id = '${ACTOR_USER_ID[actor] ?? IDS.founder1a}'`,
    insertSql: (actor) => ({
      sql: `INSERT INTO consents (person_id, purpose, notice_version, choice) VALUES ($1, 'speech_to_text', '1.0-draft', 'granted')`,
      params: [ACTOR_USER_ID[actor] ?? IDS.founder1a],
    }),
    updateSql: () => ({ sql: `UPDATE consents SET choice = 'withdrawn' WHERE id = $1`, params: [FIX.consent] }),
    deleteSql: () => ({ sql: `DELETE FROM consents WHERE id = $1`, params: [FIX.consent] }),
  },
  // 24. data_requests (Section 4: admin view and act; others own requests create/view)
  {
    table: "data_requests",
    expect: {
      signed_out: ALL_DENY,
      founder: { SELECT: true, INSERT: true, UPDATE: false, DELETE: false },
      mentor: { SELECT: true, INSERT: true, UPDATE: false, DELETE: false },
      portfolio_manager: { SELECT: true, INSERT: true, UPDATE: false, DELETE: false },
      admin: FULL_ACCESS,
    },
    selectSql: (actor) => `SELECT id FROM data_requests WHERE person_id = '${ACTOR_USER_ID[actor] ?? IDS.founder1a}'`,
    insertSql: (actor) => ({
      sql: `INSERT INTO data_requests (person_id, type, detail, due_on) VALUES ($1, 'export', 'Copy please', CURRENT_DATE + 30)`,
      params: [ACTOR_USER_ID[actor] ?? IDS.founder1a],
    }),
    updateSql: () => ({ sql: `UPDATE data_requests SET status = 'in_progress' WHERE id = $1`, params: [FIX.dataReq] }),
    deleteSql: () => ({ sql: `DELETE FROM data_requests WHERE id = $1`, params: [FIX.dataReq] }),
  },
  // 25. audit_log (Section 4: admin view only; immutable; everyone may trigger/append own audit row on write)
  {
    table: "audit_log",
    expect: {
      signed_out: ALL_DENY,
      founder: { SELECT: false, INSERT: true, UPDATE: false, DELETE: false },
      mentor: { SELECT: false, INSERT: true, UPDATE: false, DELETE: false },
      portfolio_manager: { SELECT: false, INSERT: true, UPDATE: false, DELETE: false },
      admin: { SELECT: true, INSERT: true, UPDATE: false, DELETE: false },
    },
    selectSql: () => `SELECT id FROM audit_log WHERE id = '${IDS.auditSeed}'`,
    insertSql: (actor) => ({
      sql: `INSERT INTO audit_log (actor_id, action, record_type) VALUES ($1, 'matrix_event', 'test')`,
      params: [ACTOR_USER_ID[actor] ?? IDS.admin],
    }),
    updateSql: () => ({ sql: `UPDATE audit_log SET action = 'tampered' WHERE id = $1`, params: [IDS.auditSeed] }),
    deleteSql: () => ({ sql: `DELETE FROM audit_log WHERE id = $1`, params: [IDS.auditSeed] }),
  },
  // 26. retention_rules (admin manage; others none)
  {
    table: "retention_rules",
    expect: { signed_out: ALL_DENY, founder: ALL_DENY, mentor: ALL_DENY, portfolio_manager: ALL_DENY, admin: FULL_ACCESS },
    selectSql: () => `SELECT id FROM retention_rules WHERE id = '${FIX.retentionRule}'`,
    insertSql: () => ({
      sql: `INSERT INTO retention_rules (record_type, keep_for, keep_days, then_do) VALUES ('matrix_rule', '30 days', 30, 'Delete')`,
      params: [],
    }),
    updateSql: () => ({ sql: `UPDATE retention_rules SET keep_days = 60 WHERE id = $1`, params: [FIX.retentionRule] }),
    deleteSql: () => ({ sql: `DELETE FROM retention_rules WHERE id = $1`, params: [FIX.retentionRule] }),
  },
  // 27. retention_runs (admin read only; job writes)
  {
    table: "retention_runs",
    expect: { signed_out: ALL_DENY, founder: ALL_DENY, mentor: ALL_DENY, portfolio_manager: ALL_DENY, admin: READ_ONLY },
    selectSql: () => `SELECT id FROM retention_runs WHERE id = '${FIX.retentionRun}'`,
    insertSql: () => ({ sql: `INSERT INTO retention_runs (job_name, dry_run) VALUES ('matrix', true)`, params: [] }),
    updateSql: () => ({ sql: `UPDATE retention_runs SET dry_run = false WHERE id = $1`, params: [FIX.retentionRun] }),
    deleteSql: () => ({ sql: `DELETE FROM retention_runs WHERE id = $1`, params: [FIX.retentionRun] }),
  },
  // 28. auth_sessions (own read/revoke; admin read/revoke; no direct insert/delete from aic_app)
  {
    table: "auth_sessions",
    expect: {
      signed_out: ALL_DENY,
      founder: { SELECT: true, INSERT: false, UPDATE: true, DELETE: false },
      mentor: { SELECT: true, INSERT: false, UPDATE: true, DELETE: false },
      portfolio_manager: { SELECT: true, INSERT: false, UPDATE: true, DELETE: false },
      admin: { SELECT: true, INSERT: false, UPDATE: true, DELETE: false },
    },
    selectSql: (actor) => `SELECT id FROM auth_sessions WHERE person_id = '${ACTOR_USER_ID[actor] ?? IDS.admin}'`,
    insertSql: (actor) => ({
      sql: `INSERT INTO auth_sessions (person_id, token_hash, expires_at) VALUES ($1, 'matrix-ses-hash', now() + INTERVAL '1 hour')`,
      params: [ACTOR_USER_ID[actor] ?? IDS.admin],
    }),
    updateSql: (actor) => ({
      sql: `UPDATE auth_sessions SET revoked_at = now() WHERE person_id = $1`,
      params: [ACTOR_USER_ID[actor] ?? IDS.admin],
    }),
    deleteSql: () => ({ sql: `DELETE FROM auth_sessions WHERE id = $1`, params: [FIX.authSession] }),
  },
  // 29. auth_otp_codes (strictly aic_auth only; denied to all aic_app actors)
  {
    table: "auth_otp_codes",
    expect: { signed_out: ALL_DENY, founder: ALL_DENY, mentor: ALL_DENY, portfolio_manager: ALL_DENY, admin: ALL_DENY },
    selectSql: () => `SELECT id FROM auth_otp_codes`,
    insertSql: () => ({
      sql: `INSERT INTO auth_otp_codes (email_normalized, code_hash, expires_at) VALUES ('x@aic.test.invalid', 'h', now() + INTERVAL '5 minutes')`,
      params: [],
    }),
    updateSql: () => ({ sql: `UPDATE auth_otp_codes SET attempts = 1`, params: [] }),
    deleteSql: () => ({ sql: `DELETE FROM auth_otp_codes`, params: [] }),
  },
  // 30. auth_mfa (strictly aic_auth only; denied to all aic_app actors)
  {
    table: "auth_mfa",
    expect: { signed_out: ALL_DENY, founder: ALL_DENY, mentor: ALL_DENY, portfolio_manager: ALL_DENY, admin: ALL_DENY },
    selectSql: () => `SELECT id FROM auth_mfa`,
    insertSql: () => ({
      sql: `INSERT INTO auth_mfa (person_id, secret_encrypted) VALUES ($1, 'enc')`,
      params: [IDS.admin],
    }),
    updateSql: () => ({ sql: `UPDATE auth_mfa SET secret_encrypted = 'x'`, params: [] }),
    deleteSql: () => ({ sql: `DELETE FROM auth_mfa`, params: [] }),
  },
  // 31. auth_rate_limits (strictly aic_auth only; denied to all aic_app actors)
  {
    table: "auth_rate_limits",
    expect: { signed_out: ALL_DENY, founder: ALL_DENY, mentor: ALL_DENY, portfolio_manager: ALL_DENY, admin: ALL_DENY },
    selectSql: () => `SELECT id FROM auth_rate_limits`,
    insertSql: () => ({ sql: `INSERT INTO auth_rate_limits (bucket_key, count) VALUES ('b', 1)`, params: [] }),
    updateSql: () => ({ sql: `UPDATE auth_rate_limits SET count = 2`, params: [] }),
    deleteSql: () => ({ sql: `DELETE FROM auth_rate_limits`, params: [] }),
  },
];

async function seedDisposableFixtures(owner: Client, actor: Actor, action: Action): Promise<void> {
  await owner.query(`INSERT INTO profiles (id, full_name, role, status, adult_confirmed_at) VALUES ($1, 'Disposable', 'founder', 'active', now()), ($2, 'Disposable Two', 'mentor', 'active', now())`, [FIX.profile, FIX.profile2]);
  await owner.query(`INSERT INTO contact_emails (id, person_id, email, email_normalized) VALUES ($1, $2, 'disp@aic.test.invalid', 'disp@aic.test.invalid')`, [FIX.email, FIX.profile]);
  await owner.query(`INSERT INTO contact_phones (id, person_id, phone) VALUES ($1, $2, '+910000000099')`, [FIX.phone, FIX.profile]);
  // For own-phone UPDATE/DELETE checks, ensure PM1 has an own phone; for own-phone INSERT checks, free actor slot.
  if (action === "INSERT" && (actor === "founder" || actor === "mentor")) {
    await owner.query(`DELETE FROM contact_phones WHERE person_id = $1`, [ACTOR_USER_ID[actor]]);
    await owner.query(`DELETE FROM mentor_profiles WHERE mentor_id = $1`, [ACTOR_USER_ID[actor]]);
  }
  if (actor === "portfolio_manager" && (action === "UPDATE" || action === "DELETE")) {
    await owner.query(`INSERT INTO contact_phones (person_id, phone) VALUES ($1, '+910000000077') ON CONFLICT (person_id) DO NOTHING`, [IDS.pm1]);
  }
  await owner.query(`INSERT INTO cohorts (id, name, starts_on, ends_on) VALUES ($1, 'Disposable Cohort', '2027-01-01', '2027-06-30'), ($2, 'Empty Cohort', '2027-07-01', '2027-12-31')`, [FIX.cohort, FIX.cohortDelete]);
  await owner.query(`INSERT INTO startups (id, name, cohort_id, stage, vertical, product_status, portfolio_manager_id) VALUES ($1, 'Disp Co', $2, 'incubation', 'Emerging Tech', 'prototype', $3)`, [FIX.startup, FIX.cohort, IDS.pm1]);
  await owner.query(`INSERT INTO invitations (id, email_normalized, token_hash, role, expires_at, invited_by) VALUES ($1, 'disp@aic.test.invalid', 'disp-token-hash', 'founder', now() + INTERVAL '7 days', $2)`, [FIX.invitation, IDS.admin]);
  await owner.query(`INSERT INTO startup_stage_history (id, startup_id, from_stage, to_stage, changed_by) VALUES ($1, $2, 'pre-incubation', 'incubation', $3)`, [FIX.stageHist, IDS.startup1, IDS.pm1]);
  await owner.query(`INSERT INTO startup_finances (id, startup_id, financial_year, annual_revenue_inr) VALUES ($1, $2, '2024-25', 100)`, [FIX.finance, IDS.startup1]);
  await owner.query(`INSERT INTO startup_members (id, startup_id, founder_id) VALUES ($1, $2, $3)`, [FIX.member, IDS.startup1, FIX.profile]);
  await owner.query(`INSERT INTO mentor_profiles (id, mentor_id, headline) VALUES ($1, $2, 'Disp mentor')`, [FIX.mentorProfile, FIX.profile]);
  await owner.query(`INSERT INTO mentor_availability (id, mentor_id, kind, weekday, start_time, end_time) VALUES ($1, $2, 'recurring', 6, '10:00', '11:00')`, [FIX.mentorAvail, FIX.profile]);
  await owner.query(`INSERT INTO specialist_requests (id, startup_id, need, requested_by, status) VALUES ($1, $2, 'Disposable need', $3, 'submitted')`, [FIX.specReq, IDS.startup1, IDS.founder1a]);
  await owner.query(`INSERT INTO mentor_assignments (id, startup_id, mentor_id, kind, starts_on, ends_on, status) VALUES ($1, $2, $3, 'specialist', '2027-01-01', '2027-02-01', 'invited')`, [FIX.assignment, IDS.startup1, IDS.mentorSpec]);
  await owner.query(`INSERT INTO sessions (id, assignment_id, title, starts_at, duration_minutes, mode, place_or_link, scheduled_by) VALUES ($1, $2, 'Disp session', now() + INTERVAL '10 days', 60, 'online', 'https://meet.example.invalid/disp', $3)`, [FIX.session, IDS.assignA1, IDS.pm1]);
  await owner.query(`INSERT INTO sessions (id, assignment_id, title, starts_at, duration_minutes, mode, place_or_link, scheduled_by) VALUES ($1, $2, 'No note session', now() + INTERVAL '11 days', 60, 'online', 'https://meet.example.invalid/nonote', $3)`, [FIX.sesNoNote, IDS.assignA1, IDS.pm1]);
  await owner.query(`INSERT INTO session_changes (id, session_id, old_starts_at, new_starts_at, changed_by, reason) VALUES ($1, $2, now(), now() + INTERVAL '1 day', $3, 'Disp move')`, [FIX.sesChange, IDS.sesHeld, IDS.pm1]);
  await owner.query(`INSERT INTO session_notes (id, session_id, body, author_id) VALUES ($1, $2, 'Disp note', $3)`, [FIX.sesNote, FIX.session, IDS.mentorAnchorA]);
  await owner.query(`INSERT INTO session_note_conflicts (id, session_id, body, author_id, base_version) VALUES ($1, $2, 'Disp conflict', $3, 1)`, [FIX.sesConflict, IDS.sesHeld, IDS.mentorAnchorA]);
  await owner.query(`INSERT INTO next_actions (id, session_id, action, owner_id, due_on) VALUES ($1, $2, 'Disp action', $3, CURRENT_DATE + 2)`, [FIX.nextAction, IDS.sesHeld, IDS.founder1a]);
  await owner.query(`INSERT INTO reminders (id, session_id, recipient_id, kind) VALUES ($1, $2, $3, 'disp_rem')`, [FIX.reminder, IDS.sesOver, IDS.admin]);
  await owner.query(`INSERT INTO reminders (session_id, recipient_id, kind) VALUES ($1, $2, 'disp_rem'), ($1, $3, 'disp_rem'), ($1, $4, 'disp_rem')`, [IDS.sesOver, IDS.pm1, IDS.mentorAnchorA, IDS.founder1a]);
  await owner.query(`INSERT INTO report_notes (id, month, scope, body, author_id) VALUES ($1, '2026-12-01', 'global', 'Disp global', $2)`, [FIX.reportNote, IDS.admin]);
  await owner.query(`INSERT INTO report_notes (month, scope, body, author_id) VALUES ('2026-12-01', $1, 'Disp PM note', $2)`, [`pm:${IDS.pm1}`, IDS.pm1]);
  await owner.query(`INSERT INTO notices (id, version, language, body, published_at) VALUES ($1, '0.1-disp', 'en', 'Disp notice', now())`, [FIX.notice]);
  await owner.query(`INSERT INTO consents (id, person_id, purpose, notice_version, choice) VALUES ($1, $2, 'speech_to_text', '1.0-draft', 'granted')`, [FIX.consent, IDS.founder1a]);
  await owner.query(`INSERT INTO consents (person_id, purpose, notice_version, choice) VALUES ($1, 'speech_to_text', '1.0-draft', 'granted')`, [IDS.pm1]);
  await owner.query(`INSERT INTO data_requests (id, person_id, type, detail, due_on) VALUES ($1, $2, 'export', 'Disp req', CURRENT_DATE + 30)`, [FIX.dataReq, IDS.founder1a]);
  await owner.query(`INSERT INTO data_requests (person_id, type, detail, due_on) VALUES ($1, 'export', 'Disp req m', CURRENT_DATE + 30), ($2, 'export', 'Disp req pm', CURRENT_DATE + 30), ($3, 'export', 'Disp req a', CURRENT_DATE + 30)`, [IDS.mentorAnchorA, IDS.pm1, IDS.admin]);
  await owner.query(`INSERT INTO retention_rules (id, record_type, keep_for, keep_days, then_do) VALUES ($1, 'disp_rule', '10 days', 10, 'Delete')`, [FIX.retentionRule]);
  await owner.query(`INSERT INTO retention_runs (id, job_name, dry_run) VALUES ($1, 'disp_job', true)`, [FIX.retentionRun]);
  await owner.query(`INSERT INTO auth_sessions (id, person_id, token_hash, expires_at) VALUES ($1, $2, 'disp-s-admin', now() + INTERVAL '2 hours'), ($3, $4, 'disp-s-mentor', now() + INTERVAL '2 hours'), ($5, $6, 'disp-s-pm', now() + INTERVAL '2 hours'), ($7, $8, 'disp-s-founder', now() + INTERVAL '2 hours')`, [FIX.authSession, IDS.admin, FIX.authSessionMentor, IDS.mentorAnchorA, FIX.authSessionPm, IDS.pm1, FIX.authSessionFounder, IDS.founder1a]);
}

describe("full 620-check access matrix (31 tables x 5 actors x 4 actions)", () => {
  it("covers every table in public schema and runs all 620 checks with zero mismatches", async () => {
    const owner = new Client({ connectionString: ADMIN_URL });
    await owner.connect();
    let tableNames: string[] = [];
    try {
      const res = await owner.query<{ tablename: string }>(
        `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`
      );
      tableNames = res.rows.map((r) => r.tablename);
    } finally {
      await owner.end();
    }

    const matrixTables = MATRIX.map((m) => m.table).sort();
    expect(tableNames).toHaveLength(31);
    expect(matrixTables).toEqual(tableNames);

    const mismatches: string[] = [];
    let totalChecks = 0;
    const client = new Client({ connectionString: ADMIN_URL });
    await client.connect();

    for (const spec of MATRIX) {
      for (const actor of ACTORS) {
        const uid = ACTOR_USER_ID[actor] ?? "";
        for (const action of ACTIONS) {
          totalChecks += 1;
          const expectedAllowed = spec.expect[actor][action];

          await client.query("BEGIN");
          try {
            await seedDisposableFixtures(client, actor, action);
            await client.query("SET LOCAL ROLE aic_app");
            await client.query("SELECT set_config('app.user_id', $1, true)", [uid]);

            let actuallyAllowed = false;
            try {
              if (action === "SELECT") {
                const res = await client.query(spec.selectSql(actor));
                actuallyAllowed = (res.rowCount ?? 0) > 0;
              } else if (action === "INSERT") {
                const stmt = spec.insertSql(actor, uid);
                const res = await client.query(stmt.sql, stmt.params);
                actuallyAllowed = (res.rowCount ?? 0) > 0;
              } else if (action === "UPDATE") {
                const stmt = spec.updateSql(actor, uid);
                const res = await client.query(stmt.sql, stmt.params);
                actuallyAllowed = (res.rowCount ?? 0) > 0;
              } else {
                const stmt = spec.deleteSql(actor, uid);
                const res = await client.query(stmt.sql, stmt.params);
                actuallyAllowed = (res.rowCount ?? 0) > 0;
              }
            } catch (err) {
              // A refusal only counts when access control refused it, not when the statement was malformed.
              const code = (err as { code?: string }).code;
              if (code !== "42501") {
                mismatches.push(`${spec.table} | ${actor} | ${action} | failed with ${code}, not an access refusal`);
              }
            }

            if (actuallyAllowed !== expectedAllowed) {
              mismatches.push(
                `${spec.table} | ${actor} | ${action} | expected=${expectedAllowed} actual=${actuallyAllowed}`
              );
            }
          } finally {
            await client.query("ROLLBACK");
          }
        }
      }
    }
    await client.end();

    expect(totalChecks).toBe(620);
    expect(mismatches).toEqual([]);
  }, 120000);

  it("confirms unprivileged connection pool works directly as aic_app (not owner)", async () => {
    const client = new Client({ connectionString: APP_URL });
    await client.connect();
    try {
      const res = await client.query<{ usr: string }>("SELECT current_user AS usr");
      expect(res.rows[0]?.usr).toBe("aic_app");
    } finally {
      await client.end();
    }
  });
});
