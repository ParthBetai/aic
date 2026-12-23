"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Message } from "@/components/ui/Message";
import { postJson } from "@/lib/post-json";

export function PrintButton({ label, failedText }: { label: string; failedText: string }) {
  const [error, setError] = useState<string | null>(null);
  const print = async () => {
    const answer = await postJson("/api/reports/export", {}, failedText);
    setError(answer.error ?? null);
    if (!answer.error) window.print();
  };
  return (
    <div className="stack-8 screen-only">
      {error ? <Message tone="error">{error}</Message> : null}
      <div>
        <Button variant="secondary" onClick={() => void print()}>
          {label}
        </Button>
      </div>
    </div>
  );
}
