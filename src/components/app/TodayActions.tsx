"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Message } from "@/components/ui/Message";
import { postJson } from "@/lib/post-json";

export interface TodayAction {
  label: string;
  /** Replaces the label once the server has asked for a second look. */
  confirmLabel?: string;
  url: string;
  body: Record<string, unknown>;
  done: string;
  undo?: { url: string; body: Record<string, unknown> };
}

export interface TodayActionsProps {
  actions: ReadonlyArray<TodayAction>;
  links?: ReadonlyArray<{ href: string; label: string }>;
  /** Names the thing being acted on, so ten equal buttons sound different to a screen reader. */
  about: string;
  undoLabel: string;
  failedText: string;
  mainFirst?: boolean;
}

/** Acts on one item without leaving the page. The answer takes the place of the buttons, with an undo beside it. */
export function TodayActions({ actions, links = [], about, undoLabel, failedText, mainFirst = true }: TodayActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ action: TodayAction; text: string } | null>(null);
  const [asked, setAsked] = useState<{ action: TodayAction; warnings: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const result = useRef<HTMLParagraphElement>(null);
  const buttons = useRef<HTMLDivElement>(null);
  // The items stay, each with its undo, until the person leaves. Only then is the page read again, or going back would
  // show it as it was before.
  const acted = useRef(false);
  // The pressed button is gone, so focus moves to what replaced it. After an undo that is the first button again.
  useEffect(() => {
    if (done) result.current?.focus();
    else if (acted.current) buttons.current?.querySelector("button")?.focus();
  }, [done]);
  useEffect(
    () => () => {
      if (acted.current) router.refresh();
    },
    [router]
  );

  const send = async (url: string, body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    const answer = await postJson(url, body, failedText);
    setBusy(false);
    if (answer.error) setError(answer.error);
    return answer;
  };
  const act = async (action: TodayAction) => {
    const answer = await send(action.url, { ...action.body, confirmed: asked?.action.url === action.url });
    if (answer.warnings) setAsked({ action, warnings: answer.warnings });
    else if (!answer.error) {
      acted.current = true;
      setDone({ action, text: answer.notice ?? action.done });
    }
  };
  const takeBack = async (undo: NonNullable<TodayAction["undo"]>) => {
    if (!(await send(undo.url, undo.body)).error) {
      setDone(null);
      setAsked(null);
    }
  };

  const problem = error ? <Message tone="error">{error}</Message> : null;
  if (done) {
    const undo = done.action.undo;
    return (
      <div className="stack-8">
        <div className="row-wrap">
          <p ref={result} tabIndex={-1} role="status">
            {done.text}
          </p>
          {undo ? (
            <Button variant="secondary" disabled={busy} aria-label={`${undoLabel}: ${about}`} onClick={() => takeBack(undo)}>
              {undoLabel}
            </Button>
          ) : null}
        </div>
        {problem}
      </div>
    );
  }
  return (
    <div className="stack-8">
      {asked ? (
        <Message tone="warning">
          {asked.warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </Message>
      ) : null}
      {problem}
      <div ref={buttons} className="row-wrap">
        {actions.map((action, index) => {
          const label = (asked?.action.url === action.url && action.confirmLabel) || action.label;
          return (
            <Button
              key={action.label}
              variant={index > 0 ? "ghost" : mainFirst ? "primary" : "secondary"}
              disabled={busy}
              aria-label={`${label}: ${about}`}
              onClick={() => act(action)}
            >
              {label}
            </Button>
          );
        })}
        {links.map((link, index) => (
          <ButtonLink
            key={link.href}
            href={link.href}
            variant={actions.length > 0 || index > 0 ? "ghost" : mainFirst ? "primary" : "secondary"}
            aria-label={`${link.label}: ${about}`}
          >
            {link.label}
          </ButtonLink>
        ))}
      </div>
    </div>
  );
}
