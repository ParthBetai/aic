"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { Button, type ButtonVariant } from "@/components/ui/Button";
import { AppLink } from "@/components/ui/AppLink";
import { Message, type MessageTone } from "@/components/ui/Message";
import styles from "@/components/ui/ui.module.css";
import { postJson } from "@/lib/post-json";
import { useReady } from "@/lib/use-ready";

export interface ApiFormProps {
  action: string;
  submitLabel: string;
  /** Replaces the button text once the server has asked for a second look. */
  confirmLabel?: string;
  /** Names the thing being changed, so ten equal buttons sound different to a screen reader. */
  about?: string;
  /** Shown when the request never got an answer. */
  failedText: string;
  successText?: string;
  variant?: ButtonVariant;
  reset?: boolean;
  /** Fixed values to send with what the person typed. */
  values?: Record<string, string | boolean>;
  /** For a long form others may change meanwhile: an old value nobody touched is not saved over a newer one. */
  changedOnly?: boolean;
  children?: ReactNode;
}

const untouched = (field: Element | RadioNodeList | null): boolean =>
  field instanceof HTMLSelectElement
    ? Boolean(field.selectedOptions[0]?.defaultSelected)
    : (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && field.value === field.defaultValue;

/** Names ending in [] are sent as a list. */
function toJson(form: HTMLFormElement, changedOnly: boolean): Record<string, unknown> {
  const data = new FormData(form);
  return Object.fromEntries(
    [...new Set(data.keys())].filter((name) => !changedOnly || !untouched(form.elements.namedItem(name))).map((name) =>
      name.endsWith("[]") ? [name.slice(0, -2), data.getAll(name)] : [name, data.get(name)]
    )
  );
}

export function ApiForm({
  action,
  submitLabel,
  confirmLabel,
  about,
  failedText,
  successText,
  variant = "primary",
  reset = false,
  values,
  changedOnly = false,
  children,
}: ApiFormProps) {
  const router = useRouter();
  const messageId = useId();
  const invalid = useRef<{ field: HTMLElement; hint: string | null } | null>(null);
  /** The part of the form a refusal is about. The sentence is put there, beside the field. */
  const [place, setPlace] = useState<Element | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = useReady();
  const [message, setMessage] = useState<{ tone: MessageTone; text: string } | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const [onward, setOnward] = useState<{ href: string; label: string } | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (invalid.current) {
      const { field, hint } = invalid.current;
      field.removeAttribute("aria-invalid");
      if (hint) field.setAttribute("aria-describedby", hint);
      else field.removeAttribute("aria-describedby");
      invalid.current = null;
    }
    setBusy(true);
    setMessage(null);
    setPlace(null);
    const answer = await postJson(action, { ...toJson(form, changedOnly), ...values, confirmed: warnings.length > 0 }, failedText);
    // While the next page is on its way the button stays off, so a second press cannot add a second record.
    if (!answer.next || answer.notice) setBusy(false);
    setWarnings(answer.warnings ?? []);
    if (answer.warnings) return;
    if (answer.error) {
      setMessage({ tone: "error", text: answer.error });
      const field = answer.field ? form.elements.namedItem(answer.field) : null;
      if (field instanceof HTMLElement) {
        const hint = field.getAttribute("aria-describedby");
        invalid.current = { field, hint };
        field.setAttribute("aria-invalid", "true");
        field.setAttribute("aria-describedby", [messageId, hint].filter(Boolean).join(" "));
        setPlace(field.parentElement);
        field.focus();
      }
      return;
    }
    if (answer.next) {
      if (answer.notice && answer.onward) {
        setMessage({ tone: "warning", text: answer.notice });
        setOnward({ href: answer.next, label: answer.onward });
      } else router.push(answer.next);
      // Pages already visited still show what was there before. Going back must not bring that up again.
      router.refresh();
      return;
    }
    const done = answer.message ?? successText;
    if (answer.notice) setMessage({ tone: "warning", text: answer.notice });
    else if (done) setMessage({ tone: "success", text: done });
    if (reset) form.reset();
    router.refresh();
  };

  const label = warnings.length > 0 && confirmLabel ? confirmLabel : submitLabel;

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
    <form method="post" onSubmit={submit} onChange={() => setWarnings([])} className={styles.form} noValidate>
      {children}
      {message && place
        ? createPortal(
            <span id={messageId} role="alert" className={styles.fieldError}>
              {message.text}
            </span>,
            place
          )
        : null}
      {warnings.length > 0 ? (
        <Message tone="warning">
          {warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </Message>
      ) : null}
      {message && !place ? <Message tone={message.tone}>{message.text}</Message> : null}
      <div>
        <Button type="submit" variant={variant} disabled={busy || !ready} aria-label={about ? `${label}: ${about}` : undefined}>
          {label}
        </Button>
      </div>
    </form>
  );
}
