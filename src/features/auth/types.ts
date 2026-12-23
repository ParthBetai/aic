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

export interface RoleAccessRow {
  record: string;
  admin: string;
  portfolio_manager: string;
  mentor: string;
  founder: string;
}

/**
 * Single source of truth for the admin "preview role rules" view.
 * Shows rules only, never a real person's screen.
 */
export const ROLE_RULES_MATRIX: ReadonlyArray<RoleAccessRow> = [
  {
    record: "Startup record",
    admin: "View and edit all",
    portfolio_manager: "View and edit the ones they manage",
    mentor: "View assigned",
    founder: "View own; edit synopsis and product status",
  },
  {
    record: "Cohort, stage, vertical",
    admin: "Edit",
    portfolio_manager: "Edit for the ones they manage",
    mentor: "View assigned",
    founder: "View own",
  },
  {
    record: "Revenue and funding",
    admin: "View and edit all",
    portfolio_manager: "View and edit the ones they manage",
    mentor: "View only as that startup's anchor mentor",
    founder: "View and edit own",
  },
  {
    record: "Mentor profiles",
    admin: "View and edit all",
    portfolio_manager: "View all",
    mentor: "View and edit own",
    founder: "View name and expertise of their own mentors",
  },
  {
    record: "Anchor assignments",
    admin: "Create, edit, end",
    portfolio_manager: "View for the ones they manage",
    mentor: "View own",
    founder: "View own",
  },
  {
    record: "Specialist requests",
    admin: "Approve or decline",
    portfolio_manager: "Create, view, and propose a mentor",
    mentor: "View once invited",
    founder: "Create and view own",
  },
  {
    record: "Sessions",
    admin: "View and edit all",
    portfolio_manager: "Create and edit for the ones they manage",
    mentor: "View own; record whether it happened",
    founder: "View own",
  },
  {
    record: "Notes and next actions",
    admin: "View and edit all",
    portfolio_manager: "View and edit for the ones they manage",
    mentor: "Create and edit for own sessions",
    founder: "View own; mark own actions done",
  },
  {
    record: "Dashboard and report",
    admin: "All startups",
    portfolio_manager: "The ones they manage",
    mentor: "Own sessions",
    founder: "Own sessions",
  },
  {
    record: "Phone numbers",
    admin: "View",
    portfolio_manager: "View for the ones they manage, with consent",
    mentor: "View and edit own",
    founder: "View and edit own",
  },
  {
    record: "Accounts and roles",
    admin: "Invite, change, close",
    portfolio_manager: "None",
    mentor: "None",
    founder: "None",
  },
  {
    record: "Own data and consents",
    admin: "View and change own",
    portfolio_manager: "View and change own",
    mentor: "View and change own",
    founder: "View and change own",
  },
  {
    record: "Data request queue",
    admin: "View and act",
    portfolio_manager: "Own requests",
    mentor: "Own requests",
    founder: "Own requests",
  },
  {
    record: "Audit log",
    admin: "View only",
    portfolio_manager: "None",
    mentor: "None",
    founder: "None",
  },
];
