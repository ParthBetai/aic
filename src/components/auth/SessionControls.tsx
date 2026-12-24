"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Message } from "@/components/ui/Message";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import type { ActiveSessionSummary } from "@/features/auth/repo";
import { useUnsentSession } from "@/features/sessions/draft-store";
import type { Dictionary } from "@/i18n/en";
import { clearDevice } from "@/lib/device-store";
import { formatIstDateTime } from "@/lib/format";

export interface SessionControlsProps {
  userId: string;
  sessions: ReadonlyArray<ActiveSessionSummary>;
  currentSessionId: string;
  labels: Dictionary["auth"];
  commonLabels: Dictionary["common"];
  dateLocale: string;
}

/** A full page load, so nothing the person had open stays in this tab's memory. */
// eslint-disable-next-line @next/next/no-location-assign-relative-destination -- an in-page move would keep it
const leave = () => window.location.assign("/sign-in?signedOut=1");

export function SessionControls({
  userId,
  sessions,
  currentSessionId,
  labels,
  commonLabels,
  dateLocale,
}: SessionControlsProps) {
  const router = useRouter();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const unsent = useUnsentSession(userId) !== null;
  const [warned, setWarned] = useState(false);

  /** Signing out clears this device, and notes that never reached the server would go with it. So it asks once. */
  const mayLeave = () => {
    if (!unsent || warned) return true;
    setWarned(true);
    return false;
  };

  const signOut = async (endpoint: string) => {
    if (!mayLeave()) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const response = await fetch(endpoint, { method: "POST" });
      if (!response.ok) throw new Error("sign out refused");
      // Only after the server has signed out: a failed attempt must not lose unsent notes.
      clearDevice();
      leave();
    } catch {
      setStatusMessage(labels.signOutFailed);
      setBusy(false);
    }
  };

  const handleRevokeOne = async (sessionId: string) => {
    if (sessionId === currentSessionId && !mayLeave()) return;
    setBusy(true);
    setStatusMessage(null);
    const response = await fetch("/api/auth/sessions/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    });
    if (response.ok) {
      if (sessionId === currentSessionId) {
        clearDevice();
        leave();
      } else router.refresh();
    } else {
      setStatusMessage(commonLabels.genericError);
    }
    setBusy(false);
  };

  const deviceName = (row: ActiveSessionSummary) =>
    `${row.userAgentSummary || labels.otherDevice}${row.id === currentSessionId ? ` (${labels.currentDevice})` : ""}`;
  const lastSeen = (row: ActiveSessionSummary) => formatIstDateTime(row.lastSeenAt, dateLocale);

  const columns: ReadonlyArray<TableColumn<ActiveSessionSummary>> = [
    {
      key: "device",
      header: labels.deviceHeader,
      isRowHeader: true,
      render: deviceName,
    },
    {
      key: "lastSeen",
      header: labels.lastActiveHeader,
      render: lastSeen,
    },
    {
      key: "action",
      header: commonLabels.actions,
      render: (row) => (
        <Button
          variant="secondary"
          disabled={busy}
          aria-label={`${labels.endSessionButton}: ${deviceName(row)}, ${lastSeen(row)}`}
          onClick={() => handleRevokeOne(row.id)}
        >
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
        captionHidden
        columns={columns}
        rows={sessions}
        getRowKey={(row) => row.id}
      />
      {warned ? <Message tone="warning">{labels.signOutUnsent}</Message> : null}
      <div className="row-wrap">
        <Button variant="secondary" disabled={busy} onClick={() => signOut("/api/auth/sign-out")}>
          {warned ? labels.signOutAnyway : commonLabels.signOut}
        </Button>
        <Button variant="danger" disabled={busy} onClick={() => signOut("/api/auth/sessions/revoke-all")}>
          {commonLabels.signOutEverywhere}
        </Button>
      </div>
    </div>
  );
}
