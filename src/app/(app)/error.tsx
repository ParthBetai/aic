"use client";

import { boundaryText } from "@/i18n/boundary";

export default function ErrorScreen({ retry }: { error: unknown; retry: () => void }) {
  const text = boundaryText[document.documentElement.lang === "hi" ? "hi" : "en"];
  return (
    <main id="main-content" className="shell-main last-resort">
      <title>{text.title}</title>
      {/* Written out, without the usual parts: this file comes with every page, and would bring them a second time. */}
      <div className="field">
        <div>
          <h1>{text.title}</h1>
          <p role="alert" className="field-say">
            {text.body}
          </p>
        </div>
        <button type="button" onClick={retry}>
          {text.retry}
        </button>
      </div>
    </main>
  );
}
