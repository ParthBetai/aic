"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Message } from "@/components/ui/Message";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import type { ActiveSessionSummary } from "@/features/auth/repo";
import type { Dictionary } from "@/i18n/en";
import { clearDevice } from "@/lib/device-store";
import { formatIstDateTime } from "@/lib/format";

export interface SessionControlsProps {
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
  sessions,
  currentSessionId,
  labels,
  commonLabels,
  dateLocale,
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
      clearDevice();
      leave();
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
        clearDevice();
        leave();
      } else router.refresh();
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
          ? `${row.userAgentSummary || labels.otherDevice} (${labels.currentDevice})`
          : row.userAgentSummary || labels.otherDevice,
    },
    {
      key: "lastSeen",
      header: labels.lastActiveHeader,
      render: (row) => formatIstDateTime(row.lastSeenAt, dateLocale),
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
        captionHidden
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
