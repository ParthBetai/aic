import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

export interface PageTopProps {
  title: ReactNode;
  /** A sentence under the title. Put each of several sentences in a span: a phone gives every one its own line. */
  lead?: ReactNode;
  /** From a page that belongs to a list: the way back to it. */
  back?: { href: string; label: string } | undefined;
  /** How the thing on this page is, in a word. */
  tag?: ReactNode;
  /** With larger letters: the pages people come to first. */
  tall?: boolean;
  /** What can be done with the whole page. */
  children?: ReactNode;
}

/** The red field at the top of every page. Its styles are in frame.css. */
export function PageTop({ title, lead, back, tag, tall = false, children }: PageTopProps) {
  return (
    <div className={tall ? "field field-tall" : "field"}>
      {back ? (
        <Link href={back.href} className="back-link">
          <Icon name="back" />
          {back.label}
        </Link>
      ) : null}
      <div>
        <div className="field-title">
          <h1 tabIndex={-1}>{title}</h1>
          {tag}
        </div>
        {lead ? <p className="field-say">{lead}</p> : null}
      </div>
      {children ? <div className="field-do">{children}</div> : null}
    </div>
  );
}
