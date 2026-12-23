"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Message } from "@/components/ui/Message";
import { postJson } from "@/lib/post-json";

/** Asks with POST, so nothing personal is ever in an address, and saves the answer as a file. */
export function DownloadButton({ url, label, failedText }: { url: string; label: string; failedText: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    const answer = await postJson<{ file?: string }>(url, {}, failedText);
    setBusy(false);
    setError(answer.file ? null : (answer.error ?? failedText));
    if (!answer.file) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([answer.file], { type: "application/json" }));
    link.download = "my-data.json";
    link.click();
    URL.revokeObjectURL(link.href);
  };
  return (
    <div className="stack-8">
      {error ? <Message tone="error">{error}</Message> : null}
      <div>
        <Button variant="secondary" disabled={busy} onClick={() => void download()}>
          {label}
        </Button>
      </div>
    </div>
  );
}
