"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, type ButtonVariant } from "@/components/ui/Button";
import { Message, type MessageTone } from "@/components/ui/Message";

export interface ApiFormProps {
  action: string;
  submitLabel: string;
  /** Replaces the button text once the server has asked for a second look. */
  confirmLabel?: string;
  /** Shown when the request never got an answer. */
  failedText: string;
  successText?: string;
  variant?: ButtonVariant;
  reset?: boolean;
  /** Fixed values to send with what the person typed. */
  values?: Record<string, string | boolean>;
  children?: ReactNode;
}

interface ApiAnswer {
  error?: string;
  field?: string;
  warnings?: string[];
  next?: string;
  message?: string;
  notice?: string;
}

/** Names ending in [] are sent as a list. */
function toJson(form: HTMLFormElement): Record<string, unknown> {
  const data = new FormData(form);
  return Object.fromEntries(
    [...new Set(data.keys())].map((name) =>
      name.endsWith("[]") ? [name.slice(0, -2), data.getAll(name)] : [name, data.get(name)]
    )
  );
}

export function ApiForm({
  action,
  submitLabel,
  confirmLabel,
  failedText,
  successText,
  variant = "primary",
  reset = false,
  values,
  children,
}: ApiFormProps) {
  const router = useRouter();
  const invalid = useRef<Element | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: MessageTone; text: string } | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    invalid.current?.removeAttribute("aria-invalid");
    setBusy(true);
    setMessage(null);
    let answer: ApiAnswer = { error: failedText };
    try {
      const response = await fetch(action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...toJson(form), ...values, confirmed: warnings.length > 0 }),
      });
      answer = (await response.json()) as ApiAnswer;
      if (!response.ok && !answer.warnings) answer = { error: failedText, ...answer };
    } catch {
      // No answer: keep failedText.
    }
    setBusy(false);
    setWarnings(answer.warnings ?? []);
    if (answer.warnings) return;
    if (answer.error) {
      setMessage({ tone: "error", text: answer.error });
      const field = answer.field ? form.elements.namedItem(answer.field) : null;
      if (field instanceof HTMLElement) {
        field.setAttribute("aria-invalid", "true");
        field.focus();
        invalid.current = field;
      }
      return;
    }
    if (answer.next) {
      router.push(answer.next);
      return;
    }
    const done = answer.message ?? successText;
    if (answer.notice) setMessage({ tone: "warning", text: answer.notice });
    else if (done) setMessage({ tone: "success", text: done });
    if (reset) form.reset();
    router.refresh();
  };

  return (
    // A changed answer needs a fresh look, so the earlier warning no longer counts.
    <form method="post" onSubmit={submit} onChange={() => setWarnings([])} className="stack-16">
      {message ? <Message tone={message.tone}>{message.text}</Message> : null}
      {children}
      {warnings.length > 0 ? (
        <Message tone="warning">
          {warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </Message>
      ) : null}
      <div>
        <Button type="submit" variant={variant} disabled={busy}>
          {warnings.length > 0 && confirmLabel ? confirmLabel : submitLabel}
        </Button>
      </div>
    </form>
  );
}
