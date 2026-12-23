"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { SelectField } from "@/components/ui/SelectField";
import { Message } from "@/components/ui/Message";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import type { ActiveSessionSummary, AdminStaffSummary } from "@/features/auth/repo";
import type { Dictionary } from "@/i18n/en";
import { formatIstDateTime } from "@/lib/format";

function clearLocalDraftStorage(): void {
  try {
    window.localStorage.clear();
    window.sessionStorage.clear();
    if ("indexedDB" in window) {
      window.indexedDB.deleteDatabase("aic-workspace-offline");
    }
  } catch {
    // Ignore storage cleanup restrictions in private browsing modes.
  }
}

export interface SessionControlsProps {
  sessions: ReadonlyArray<ActiveSessionSummary>;
  currentSessionId: string;
  labels: Dictionary["auth"];
  commonLabels: Dictionary["common"];
}

export function SessionControls({
  sessions,
  currentSessionId,
  labels,
  commonLabels,
}: SessionControlsProps) {
  const router = useRouter();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const signOut = async (endpoint: string) => {
    setBusy(true);
    setStatusMessage(null);
    try {
      const response = await fetch(endpoint, { method: "POST" });
      if (!response.ok) throw new Error("sign out refused");
      // Only after the server has signed out: a failed attempt must not lose unsent notes.
      clearLocalDraftStorage();
      router.push("/sign-in?signedOut=1");
      router.refresh();
    } catch {
      setStatusMessage(labels.signOutFailed);
      setBusy(false);
    }
  };

  const handleRevokeOne = async (sessionId: string) => {
    setBusy(true);
    setStatusMessage(null);
    const response = await fetch("/api/auth/sessions/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    });
    if (response.ok) {
      if (sessionId === currentSessionId) {
        clearLocalDraftStorage();
        router.push("/sign-in?signedOut=1");
      }
      router.refresh();
    } else {
      setStatusMessage(commonLabels.genericError);
    }
    setBusy(false);
  };

  const columns: ReadonlyArray<TableColumn<ActiveSessionSummary>> = [
    {
      key: "device",
      header: labels.deviceHeader,
      isRowHeader: true,
      render: (row) =>
        row.id === currentSessionId
          ? `${row.userAgentSummary} (${labels.currentDevice})`
          : row.userAgentSummary,
    },
    {
      key: "lastSeen",
      header: labels.lastActiveHeader,
      render: (row) => formatIstDateTime(row.lastSeenAt),
    },
    {
      key: "action",
      header: commonLabels.actions,
      render: (row) => (
        <Button variant="secondary" disabled={busy} onClick={() => handleRevokeOne(row.id)}>
          {labels.endSessionButton}
        </Button>
      ),
    },
  ];

  return (
    <div className="stack-16">
      {statusMessage ? <Message tone="error">{statusMessage}</Message> : null}
      <DataTable
        id="active-sessions"
        caption={labels.sessionsHeading}
        columns={columns}
        rows={sessions}
        getRowKey={(row) => row.id}
      />
      <div className="row-wrap">
        <Button variant="secondary" disabled={busy} onClick={() => signOut("/api/auth/sign-out")}>
          {commonLabels.signOut}
        </Button>
        <Button variant="danger" disabled={busy} onClick={() => signOut("/api/auth/sessions/revoke-all")}>
          {commonLabels.signOutEverywhere}
        </Button>
      </div>
    </div>
  );
}

export interface AdminQuickInviteProps {
  labels: Dictionary["auth"];
  roleLabels: Dictionary["roles"];
  requiredText: string;
}

export function AdminQuickInvite({ labels, roleLabels, requiredText }: AdminQuickInviteProps) {
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/auth/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const data = (await response.json()) as { sent?: boolean; error?: string };
      if (!response.ok) {
        setMessage({ tone: "error", text: data.error ?? labels.inviteFailed });
        return;
      }
      setMessage({ tone: "success", text: labels.inviteSent });
      form.reset();
    } catch {
      setMessage({ tone: "error", text: labels.inviteFailed });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form method="post" onSubmit={handleSubmit} className="stack-16" style={{ maxWidth: "480px" }}>
      {message ? <Message tone={message.tone}>{message.text}</Message> : null}
      <TextField
        id="invite-email"
        name="email"
        type="email"
        autoComplete="off"
        label={labels.emailLabel}
        required
        requiredText={requiredText}
      />
      <SelectField
        id="invite-role"
        name="role"
        label={labels.inviteRoleLabel}
        options={[
          { value: "founder", label: roleLabels.founder },
          { value: "mentor", label: roleLabels.mentor },
          { value: "portfolio_manager", label: roleLabels.portfolio_manager },
          { value: "admin", label: roleLabels.admin },
        ]}
      />
      <div>
        <Button type="submit" disabled={busy}>
          {labels.inviteButton}
        </Button>
      </div>
    </form>
  );
}

export interface AdminMfaResetPanelProps {
  staff: ReadonlyArray<AdminStaffSummary>;
  labels: Dictionary["auth"];
  roleLabels: Dictionary["roles"];
}

export function AdminMfaResetPanel({ staff, labels, roleLabels }: AdminMfaResetPanelProps) {
  const [selectedId, setSelectedId] = useState(staff[0]?.id ?? "");
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (staff.length === 0) {
    return null;
  }

  const handleReset = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedId) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/mfa/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personId: selectedId }),
      });
      if (!response.ok) {
        setMessage({ tone: "error", text: labels.mfaResetFailed });
        return;
      }
      setMessage({ tone: "success", text: labels.mfaResetDone });
    } catch {
      setMessage({ tone: "error", text: labels.mfaResetFailed });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form method="post" onSubmit={handleReset} className="stack-16" style={{ maxWidth: "480px" }}>
      {message ? <Message tone={message.tone}>{message.text}</Message> : null}
      <SelectField
        id="mfa-reset-person"
        name="personId"
        label={labels.mfaPersonHeader}
        value={selectedId}
        onChange={(e) => setSelectedId(e.target.value)}
        options={staff.map((person) => ({
          value: person.id,
          label: `${person.fullName} (${roleLabels[person.role]})`,
        }))}
      />
      <div>
        <Button type="submit" variant="danger" disabled={busy}>
          {labels.mfaResetButton}
        </Button>
      </div>
    </form>
  );
}
