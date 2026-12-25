import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

/** `about` is added to the summary for a screen reader, where several on a page would sound the same. */
export function Disclosure({ summary, about, children }: { summary: string; about?: string; children: ReactNode }) {
  return (
    <details className={styles.disclosure}>
      <summary className={styles.disclosureSummary} aria-label={about ? `${summary}: ${about}` : undefined}>{summary}</summary>
      <div className={`stack-16 ${styles.disclosureBody}`}>{children}</div>
    </details>
  );
}
