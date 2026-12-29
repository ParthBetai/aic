import type { ReactNode } from "react";

/** `about` is added to the summary for a screen reader, where several on a page would sound the same. */
export function Disclosure({
  id,
  summary,
  about,
  open,
  isChange = false,
  children,
}: {
  id?: string;
  summary: string;
  about?: string;
  /** Open from the start, for someone who has already said what they want. */
  open?: boolean;
  /** Changes what is there, and adds nothing: without a plus. */
  isChange?: boolean;
  children: ReactNode;
}) {
  return (
    <details id={id} open={open} className={isChange ? "disclosure disclosure-change" : "disclosure"}>
      <summary className="disclosure-summary" aria-label={about ? `${summary}: ${about}` : undefined}>{summary}</summary>
      <div className="stack-16 disclosure-body">{children}</div>
    </details>
  );
}
