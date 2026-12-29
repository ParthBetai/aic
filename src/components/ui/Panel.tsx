import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

export interface PanelProps {
  /** Unique on the page. The heading gets `${id}-heading`, so a link can lead straight to it. */
  id: string;
  title: string;
  /** What this part is for and what to do here, in a sentence or two. The walkthrough reads it out. */
  about: string;
  /** Puts it under the title too: where there is no walkthrough, and where it says something people need while they act. */
  showAbout?: boolean;
  /** Where the page has just said the same. A screen reader and the walkthrough still have it. */
  hideTitle?: boolean;
  className?: string;
  children: ReactNode;
}

/** One part of a page: a white sheet with its name. */
export function Panel({ id, title, about, showAbout = false, hideTitle = false, className, children }: PanelProps) {
  return (
    <section className={[styles.panel, className ?? ""].filter(Boolean).join(" ")} aria-labelledby={`${id}-heading`} data-guide={about}>
      {hideTitle ? (
        <h2 id={`${id}-heading`} className="visually-hidden">
          {title}
        </h2>
      ) : (
        <div className="panel-head">
          <h2 id={`${id}-heading`}>{title}</h2>
          {showAbout ? <p className="muted-text">{about}</p> : null}
        </div>
      )}
      {children}
    </section>
  );
}

/** Things that belong together inside a sheet, or alone. */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={[styles.card, className ?? ""].filter(Boolean).join(" ")}>{children}</div>;
}
