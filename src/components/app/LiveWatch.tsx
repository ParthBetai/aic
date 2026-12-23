"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import styles from "@/components/ui/ui.module.css";
import { useUnsentSession } from "@/features/sessions/draft-store";

// shortcut: every open page asks every 5 seconds; move to a push channel if several hundred people work at once.
const CHECK_EVERY_MS = 5000;

export interface LiveWatchProps {
  userId: string;
  pulse: string;
  sessionId: string | null;
  labels: { offline: string; unsent: string; openUnsent: string };
}

function subscribeOnline(listener: () => void): () => void {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

export function LiveWatch({ userId, pulse, sessionId, labels }: LiveWatchProps) {
  const router = useRouter();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const unsent = useUnsentSession(userId);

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
      {unsent && unsent !== sessionId ? (
        <p className={styles.offlineBanner}>
          {labels.unsent} <Link href={`/sessions/${unsent}`}>{labels.openUnsent}</Link>
        </p>
      ) : null}
    </div>
  );
}
