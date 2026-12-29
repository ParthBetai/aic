import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

export interface PanelProps {
  /** Unique on the page. The heading gets `${id}-heading`, so a link can lead straight to it. */
  id: string;
  title: string;
  /** Round buttons beside the heading. */
  tools?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** One part of a page, with its heading. */
export function Panel({ id, title, tools, className, children }: PanelProps) {
  return (
    <section className={[styles.panel, className ?? ""].filter(Boolean).join(" ")} aria-labelledby={`${id}-heading`}>
      <div className="panel-head">
        <h2 id={`${id}-heading`}>{title}</h2>
        {tools ? <div className={`${styles.panelTools} screen-only`}>{tools}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** A white surface inside a panel, or alone. */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={[styles.card, className ?? ""].filter(Boolean).join(" ")}>{children}</div>;
}
