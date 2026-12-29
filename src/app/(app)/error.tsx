"use client";

import { boundaryText } from "@/i18n/boundary";

export default function ErrorScreen({ retry }: { error: unknown; retry: () => void }) {
  const text = boundaryText[document.documentElement.lang === "hi" ? "hi" : "en"];
  return (
    <main id="main-content" className="shell-main lone last-resort">
      <title>{text.title}</title>
      <h1>{text.title}</h1>
      <p role="alert">{text.body}</p>
      <div>
        {/* Not the usual Button: this file comes with every page, and would bring all the styles a second time. */}
        <button type="button" onClick={retry}>
          {text.retry}
        </button>
      </div>
    </main>
  );
}
