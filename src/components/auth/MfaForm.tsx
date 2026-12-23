"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { CheckboxField, TextField } from "@/components/ui/Field";
import { Message } from "@/components/ui/Message";
import type { Dictionary } from "@/i18n/en";
import { useReady } from "@/lib/use-ready";

export interface MfaFormProps {
  labels: Dictionary["auth"];
  requiredText: string;
  alreadyEnrolled: boolean;
  qrDataUrl?: string | undefined;
  secretBase32?: string | undefined;
}

export function MfaForm({
  labels,
  requiredText,
  alreadyEnrolled,
  qrDataUrl,
  secretBase32,
}: MfaFormProps) {
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  const [nextPath, setNextPath] = useState("/");
  const [busy, setBusy] = useState(false);
  const ready = useReady();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Uncontrolled inputs keep whatever was typed before this script loaded.
    const code = new FormData(event.currentTarget).get("code");
    setBusy(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = (await response.json()) as {
        nextPath?: string;
        recoveryCodes?: string[];
        error?: string;
      };
      if (!response.ok) {
        setErrorMessage(data.error ?? labels.mfaInvalidError);
        return;
      }

      setNextPath(data.nextPath ?? "/");
      if (data.recoveryCodes && data.recoveryCodes.length > 0) {
        setRecoveryCodes(data.recoveryCodes);
        return;
      }
      router.push(data.nextPath ?? "/");
      router.refresh();
    } catch {
      setErrorMessage(labels.noAnswer);
    } finally {
      setBusy(false);
    }
  };

  if (recoveryCodes) {
    return (
      <div className="stack-16">
        <Message tone="warning" title={labels.mfaRecoveryTitle}>
          {labels.mfaRecoveryIntro}
        </Message>
        <ul className="stack-8" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {recoveryCodes.map((rec) => (
            <li key={rec}>
              <code>{rec}</code>
            </li>
          ))}
        </ul>
        <CheckboxField
          id="mfa-recovery-ack"
          label={labels.mfaRecoveryAck}
          checked={savedConfirmed}
          onChange={(e) => setSavedConfirmed(e.target.checked)}
        />
        <div>
          <Button
            disabled={!savedConfirmed}
            onClick={() => {
              router.push(nextPath);
              router.refresh();
            }}
          >
            {labels.mfaVerifyButton}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="stack-16">
      {!alreadyEnrolled && qrDataUrl && secretBase32 ? (
        <div className="stack-12">
          <p>{labels.mfaEnrollIntro}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qrDataUrl} alt={labels.mfaEnrollTitle} width={200} height={200} />
          <div className="stack-4">
            <span className="muted-text">{labels.mfaSecretLabel}</span>
            <code style={{ wordBreak: "break-all", letterSpacing: "0.06em" }}>{secretBase32}</code>
          </div>
        </div>
      ) : null}

      <form method="post" onSubmit={handleSubmit} className="stack-16" noValidate>
        <TextField
          id="mfa-code"
          name="code"
          type="text"
          autoComplete="one-time-code"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="done"
          label={labels.mfaCodeLabel}
          hint={labels.mfaCodeHint}
          required
          requiredText={requiredText}
          {...(errorMessage ? { error: errorMessage } : {})}
        />
        <div>
          <Button type="submit" disabled={busy || !ready}>
            {labels.mfaVerifyButton}
          </Button>
        </div>
      </form>
    </div>
  );
}
