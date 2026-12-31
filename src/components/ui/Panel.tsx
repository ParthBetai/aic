import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

export interface PanelProps {
  /** Unique on the page. The heading gets `${id}-heading`, so a link can lead straight to it. */
  id: string;
  title: ReactNode;
  /** What this part is for and what to do here, in a sentence or two. The walkthrough reads it out. */
  about: string;
  /** Puts it under the title too: where there is no walkthrough, and where it says something people need while they act. */
  showAbout?: boolean;
  /** Where the page has just said the same. A screen reader and the walkthrough still have it. */
  hideTitle?: boolean;
  /** Stands at the far end of the line of the title: a link to something that belongs to this part. */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** One part of a page: its name, and what is in it. */
export function Panel({ id, title, about, showAbout = false, hideTitle = false, aside, className, children }: PanelProps) {
  return (
    <section className={[styles.panel, className ?? ""].filter(Boolean).join(" ")} aria-labelledby={`${id}-heading`} data-guide={about}>
      {hideTitle ? (
        <h2 id={`${id}-heading`} className="visually-hidden">
          {title}
        </h2>
      ) : (
        <div className="panel-head">
          {aside ? (
            <div className="panel-line">
              <h2 id={`${id}-heading`}>{title}</h2>
              {aside}
            </div>
          ) : (
            <h2 id={`${id}-heading`}>{title}</h2>
          )}
          {showAbout ? <p className="muted-text">{about}</p> : null}
        </div>
      )}
      {children}
    </section>
  );
}

/** Things that belong together. */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={[styles.card, className ?? ""].filter(Boolean).join(" ")}>{children}</div>;
}
