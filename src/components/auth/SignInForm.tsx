"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { Message } from "@/components/ui/Message";
import { Panel } from "@/components/ui/Panel";
import type { Dictionary } from "@/i18n/en";
import { useReady } from "@/lib/use-ready";

export interface SignInFormProps {
  /** The page they were on the way to, and the second step on the way there. */
  next: string;
  secondStep: string;
  /** Invented people to go in as. Empty except in a demo. */
  demo: ReadonlyArray<{ email: string; label: string }>;
  labels: Dictionary["auth"];
  requiredText: string;
}

export function SignInForm({ next, secondStep, demo, labels, requiredText }: SignInFormProps) {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = useReady();

  const requestCode = async (email: string) => {
    setBusy(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      const response = await fetch("/api/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) {
        setErrorMessage(data.error ?? labels.emailHint);
        return;
      }
      setInfoMessage(data.message ?? labels.codeSentNeutral);
      setStep("code");
    } catch {
      setErrorMessage(labels.noAnswer);
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Uncontrolled inputs keep whatever was typed before this script loaded.
    const typed = String(new FormData(event.currentTarget).get("email"));
    setEmail(typed);
    void requestCode(typed);
  };

  const handleVerifyOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get("code");
    setBusy(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code }),
      });
      const data = (await response.json()) as { nextPath?: string; error?: string };
      if (!response.ok) {
        setErrorMessage(data.error ?? labels.invalidCodeError);
        setBusy(false);
        return;
      }
      router.push(data.nextPath === "/mfa" ? secondStep : next);
      router.refresh();
    } catch {
      setErrorMessage(labels.noAnswer);
      setBusy(false);
    }
  };

  return (
    <Panel
      id="step"
      title={step === "email" ? labels.stepEmail : labels.stepCode}
      about={step === "email" ? labels.signInIntro : labels.codeHint}
    >
      {infoMessage ? <Message tone="info">{infoMessage}</Message> : null}

      {step === "email" ? (
        <form method="post" onSubmit={handleRequestOtp} className="stack-16" noValidate>
          <TextField
            id="signin-email"
            name="email"
            type="email"
            autoComplete="email"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="send"
            label={labels.emailLabel}
            required
            requiredText={requiredText}
            {...(errorMessage ? { error: errorMessage } : {})}
            defaultValue={email}
            // Back from the code step, not on first arrival.
            autoFocus={email !== ""}
          />
          <div>
            <Button type="submit" disabled={busy || !ready}>
              {labels.sendCodeButton}
            </Button>
          </div>
          {demo.length > 0 ? (
            <div className="stack-8">
              <p>{labels.demoPick}</p>
              <div className="row-wrap">
                {demo.map((person) => (
                  <Button
                    key={person.email}
                    variant="secondary"
                    disabled={busy || !ready}
                    onClick={() => {
                      setEmail(person.email);
                      void requestCode(person.email);
                    }}
                  >
                    {person.label}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
        </form>
      ) : (
        <form method="post" onSubmit={handleVerifyOtp} className="stack-16" noValidate>
          <p className="muted-text">{email}</p>
          <TextField
            id="signin-code"
            autoFocus
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            enterKeyHint="done"
            label={labels.codeLabel}
            required
            requiredText={requiredText}
            {...(errorMessage ? { error: errorMessage } : {})}
          />
          <div className="row-wrap">
            <Button type="submit" disabled={busy || !ready}>
              {labels.verifyCodeButton}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => void requestCode(email)}>
              {labels.resendCodeButton}
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setStep("email");
                setErrorMessage(null);
                setInfoMessage(null);
              }}
            >
              {labels.otherEmailButton}
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}
