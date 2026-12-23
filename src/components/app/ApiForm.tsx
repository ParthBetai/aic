"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, type ButtonVariant } from "@/components/ui/Button";
import { AppLink } from "@/components/ui/AppLink";
import { Message, type MessageTone } from "@/components/ui/Message";
import { postJson } from "@/lib/post-json";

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

  const [onward, setOnward] = useState<{ href: string; label: string } | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    invalid.current?.removeAttribute("aria-invalid");
    setBusy(true);
    setMessage(null);
    const answer = await postJson(action, { ...toJson(form), ...values, confirmed: warnings.length > 0 }, failedText);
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
      if (answer.notice && answer.onward) {
        setMessage({ tone: "warning", text: answer.notice });
        setOnward({ href: answer.next, label: answer.onward });
      } else router.push(answer.next);
      return;
    }
    const done = answer.message ?? successText;
    if (answer.notice) setMessage({ tone: "warning", text: answer.notice });
    else if (done) setMessage({ tone: "success", text: done });
    if (reset) form.reset();
    router.refresh();
  };

  // It is saved. Only the notice is left to read, so the form cannot be sent a second time.
  if (message && onward) {
    return (
      <Message tone={message.tone} action={<AppLink href={onward.href}>{onward.label}</AppLink>}>
        {message.text}
      </Message>
    );
  }

  return (
    // Not checked by the browser: its messages are in its own language, not the page's. The server checks and answers.
    // A changed answer needs a fresh look, so the earlier warning no longer counts.
    <form method="post" onSubmit={submit} onChange={() => setWarnings([])} className="stack-16" noValidate>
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
