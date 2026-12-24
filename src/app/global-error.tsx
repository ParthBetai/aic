"use client";

import "./globals.css";
import { fontClasses } from "./fonts";
import { boundaryText } from "@/i18n/boundary";

/** Shown when even the page frame fails, before the language is known. So it says it in both. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" className={fontClasses}>
      <body>
        <title>{boundaryText.en.title}</title>
        <main className="shell-main stack-32">
          {Object.entries(boundaryText).map(([lang, text]) => (
            <section key={lang} lang={lang} className="stack-12">
              <h1>{text.title}</h1>
              <p>{text.body}</p>
              <p>
                <button type="button" onClick={() => retry()}>
                  {text.retry}
                </button>
              </p>
            </section>
          ))}
        </main>
      </body>
    </html>
  );
}
