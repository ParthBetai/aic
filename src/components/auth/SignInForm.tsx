"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { Message } from "@/components/ui/Message";
import type { Dictionary } from "@/i18n/en";

export interface SignInFormProps {
  labels: Dictionary["auth"];
  requiredText: string;
}

export function SignInForm({ labels, requiredText }: SignInFormProps) {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleRequestOtp = async (event: FormEvent) => {
    event.preventDefault();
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
      setErrorMessage(labels.emailHint);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (event: FormEvent) => {
    event.preventDefault();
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
        return;
      }
      router.push(data.nextPath ?? "/workspace");
      router.refresh();
    } catch {
      setErrorMessage(labels.invalidCodeError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack-16">
      {infoMessage ? <Message tone="info">{infoMessage}</Message> : null}
      {errorMessage ? <Message tone="error">{errorMessage}</Message> : null}

      {step === "email" ? (
        <form onSubmit={handleRequestOtp} className="stack-16">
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
            hint={labels.emailHint}
            required
            requiredText={requiredText}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (errorMessage) setErrorMessage(null);
            }}
          />
          <div>
            <Button type="submit" disabled={busy}>
              {labels.sendCodeButton}
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="stack-16">
          <p className="muted-text">{email}</p>
          <TextField
            id="signin-code"
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            enterKeyHint="done"
            label={labels.codeLabel}
            hint={labels.codeHint}
            required
            requiredText={requiredText}
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
              if (errorMessage) setErrorMessage(null);
            }}
          />
          <div className="row-wrap">
            <Button type="submit" disabled={busy}>
              {labels.verifyCodeButton}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setStep("email");
                setCode("");
                setErrorMessage(null);
              }}
            >
              {labels.resendCodeButton}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
