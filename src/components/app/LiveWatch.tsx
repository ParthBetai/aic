"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import styles from "@/components/ui/ui.module.css";
import { draftKey, useDraft, useUnsentSession, writeDraft } from "@/features/sessions/draft-store";

// shortcut: every open page asks every 5 seconds; move to a push channel if several hundred people work at once.
const CHECK_EVERY_MS = 5000;

export interface LiveWatchProps {
  userId: string;
  pulse: string;
  sessionId: string | null;
  /** False when the page has no place to send them from, as with a cancelled session. */
  canSend: boolean;
  labels: { offline: string; unsent: string; openUnsent: string; readUnsent: string; removeUnsent: string };
}

function subscribeOnline(listener: () => void): () => void {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

export function LiveWatch({ userId, pulse, sessionId, canSend, labels }: LiveWatchProps) {
  const router = useRouter();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const unsent = useUnsentSession(userId);
  const key = draftKey(userId, unsent ?? "");
  const draft = useDraft(key);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const check = async () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        try {
          const response = await fetch("/api/pulse", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId }),
          });
          const signedOut = response.status === 401;
          const changed = response.ok && ((await response.json()) as { pulse: string }).pulse !== pulse;
          if (!stopped && (signedOut || changed)) router.refresh();
        } catch {
          // No connection: the next check tries again.
        }
      }
      if (!stopped) timer = setTimeout(check, CHECK_EVERY_MS);
    };
    // A tab that was in the background checks at once, before anyone reads an old page.
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer);
      void check();
    };
    void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, pulse, sessionId]);

  return (
    <div role="status">
      {online ? null : <p className={styles.offlineBanner}>{labels.offline}</p>}
      {unsent && !(canSend && unsent === sessionId) ? (
        <div className={styles.offlineBanner}>
          {labels.unsent} {unsent === sessionId ? null : <Link href={`/sessions/${unsent}`}>{labels.openUnsent}</Link>}
          {/* The session may be cancelled, or no longer this person's to open. Their words are still theirs. */}
          <details>
            <summary>{labels.readUnsent}</summary>
            <div className={`stack-8 ${styles.userText}`}>
              <p>{draft?.body}</p>
              {draft?.lines.map((line) => <p key={line.id}>{line.action}</p>)}
              <div>
                <Button variant="secondary" onClick={() => writeDraft(key, null)}>
                  {labels.removeUnsent}
                </Button>
              </div>
            </div>
          </details>
        </div>
      ) : null}
    </div>
  );
}
