"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { SelectField } from "@/components/ui/SelectField";
import { Message } from "@/components/ui/Message";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import type { ActiveSessionSummary } from "@/features/auth/repo";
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

  const handleSignOut = async () => {
    setBusy(true);
    clearLocalDraftStorage();
    const response = await fetch("/api/auth/sign-out", { method: "POST" });
    const data = (await response.json()) as { nextPath?: string };
    router.push(data.nextPath ?? "/sign-in?signedOut=1");
    router.refresh();
  };

  const handleSignOutAll = async () => {
    setBusy(true);
    clearLocalDraftStorage();
    const response = await fetch("/api/auth/sessions/revoke-all", { method: "POST" });
    const data = (await response.json()) as { nextPath?: string };
    router.push(data.nextPath ?? "/sign-in?signedOut=1");
    router.refresh();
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
        <Button variant="secondary" disabled={busy} onClick={handleSignOut}>
          {commonLabels.signOut}
        </Button>
        <Button variant="danger" disabled={busy} onClick={handleSignOutAll}>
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
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("founder");
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/auth/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, role }),
      });
      const data = (await response.json()) as { sent?: boolean; error?: string };
      if (!response.ok) {
        setMessage({ tone: "error", text: data.error ?? labels.inviteFailed });
        return;
      }
      setMessage({ tone: "success", text: labels.inviteSent });
      setEmail("");
    } catch {
      setMessage({ tone: "error", text: labels.inviteFailed });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="stack-16" style={{ maxWidth: "480px" }}>
      {message ? <Message tone={message.tone}>{message.text}</Message> : null}
      <TextField
        id="invite-email"
        name="email"
        type="email"
        autoComplete="off"
        label={labels.emailLabel}
        required
        requiredText={requiredText}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <SelectField
        id="invite-role"
        name="role"
        label={labels.inviteRoleLabel}
        value={role}
        onChange={(e) => setRole(e.target.value)}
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
