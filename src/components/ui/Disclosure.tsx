import type { ReactNode } from "react";

/** `about` is added to the summary for a screen reader, where several on a page would sound the same. */
export function Disclosure({
  id,
  summary,
  about,
  children,
}: {
  id?: string;
  summary: string;
  about?: string;
  children: ReactNode;
}) {
  return (
    <details id={id} className="disclosure">
      <summary className="disclosure-summary" aria-label={about ? `${summary}: ${about}` : undefined}>{summary}</summary>
      <div className="stack-16 disclosure-body">{children}</div>
    </details>
  );
}
