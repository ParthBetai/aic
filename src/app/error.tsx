"use client";

import { Button } from "@/components/ui/Button";
import { boundaryText } from "@/i18n/boundary";

export default function ErrorScreen({ retry }: { error: unknown; retry: () => void }) {
  const text = boundaryText[document.documentElement.lang === "hi" ? "hi" : "en"];
  return (
    <main id="main-content" className="shell-main stack-16">
      <title>{text.title}</title>
      <h1>{text.title}</h1>
      <p role="alert">{text.body}</p>
      <div>
        <Button onClick={retry}>{text.retry}</Button>
      </div>
    </main>
  );
}
