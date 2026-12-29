import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

export interface PanelProps {
  /** Unique on the page. The heading gets `${id}-heading`, so a link can lead straight to it. */
  id: string;
  title: string;
  /** What this part is for and what to do here, in a sentence or two. The walkthrough reads out the same words. */
  about: string;
  className?: string;
  children: ReactNode;
}

/** One part of a page: a bar with its name and what it is for, and a line around it. */
export function Panel({ id, title, about, className, children }: PanelProps) {
  return (
    <section className={[styles.panel, className ?? ""].filter(Boolean).join(" ")} aria-labelledby={`${id}-heading`} data-guide={about}>
      <div className="panel-head">
        <h2 id={`${id}-heading`}>{title}</h2>
        <p>{about}</p>
      </div>
      {children}
    </section>
  );
}

/** A smaller box inside a panel, or alone. */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={[styles.card, className ?? ""].filter(Boolean).join(" ")}>{children}</div>;
}
