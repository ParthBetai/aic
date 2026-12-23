import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

export function Disclosure({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className={styles.disclosure}>
      <summary className={styles.disclosureSummary}>{summary}</summary>
      <div className={`stack-16 ${styles.disclosureBody}`}>{children}</div>
    </details>
  );
}
