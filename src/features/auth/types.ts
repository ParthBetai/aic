import type { AppLocale } from "@/config/app";

export type UserRole = "admin" | "portfolio_manager" | "mentor" | "founder";

export interface SessionUser {
  id: string;
  sessionId: string;
  fullName: string;
  role: UserRole;
  language: AppLocale;
  mfaVerified: boolean;
  mfaRequired: boolean;
  mfaEnrolled: boolean;
}

export const ROLE_RULE_KEYS = [
  "startupRecord",
  "cohortStageVertical",
  "revenueAndFunding",
  "mentorProfiles",
  "anchorAssignments",
  "specialistRequests",
  "sessions",
  "notesAndActions",
  "dashboardAndReport",
  "phoneNumbers",
  "accountsAndRoles",
  "ownDataAndConsents",
  "dataRequestQueue",
  "auditLog",
] as const;

export type RoleRuleKey = (typeof ROLE_RULE_KEYS)[number];
