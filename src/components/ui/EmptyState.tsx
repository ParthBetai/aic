import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

export interface EmptyStateProps {
  title: string;
  body: string;
  action?: ReactNode;
}

export function EmptyState({ title, body, action }: EmptyStateProps) {
  return (
    <div className={styles.emptyState}>
      <h2 className={styles.sideHeading}>{title}</h2>
      <p className="muted-text">{body}</p>
      {action}
    </div>
  );
}
