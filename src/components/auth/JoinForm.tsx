"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { CheckboxField, TextField } from "@/components/ui/Field";
import { Message } from "@/components/ui/Message";
import { SelectField } from "@/components/ui/SelectField";
import styles from "@/components/ui/ui.module.css";
import type { Dictionary } from "@/i18n/en";
import type { AppLocale } from "@/config/app";

export interface JoinFormProps {
  token: string;
  initialLocale: AppLocale;
  labels: Dictionary["auth"];
  requiredText: string;
}

export function JoinForm({
  token,
  initialLocale,
  labels,
  requiredText,
}: JoinFormProps) {
  const router = useRouter();
  const [consentPhoneReminders, setConsentPhoneReminders] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [adultError, setAdultError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Uncontrolled inputs keep whatever was typed before this script loaded.
    const form = new FormData(event.currentTarget);
    const adultConfirmed = form.has("adultConfirmed");
    const phone = String(form.get("phone") ?? "").trim();
    setErrorMessage(null);
    setAdultError(null);

    if (!adultConfirmed) {
      setAdultError(labels.adultRequiredError);
      document.getElementById("join-adult")?.focus();
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/auth/accept-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          fullName: form.get("fullName"),
          language: form.get("language"),
          adultConfirmed,
          consentPhoneReminders: form.has("consentPhoneReminders"),
          consentSpeechToText: form.has("consentSpeechToText"),
          phone: phone || undefined,
        }),
      });
      const data = (await response.json()) as { nextPath?: string; error?: string };
      if (!response.ok) {
        setErrorMessage(data.error ?? labels.invalidInviteBody);
        return;
      }
      router.push(data.nextPath ?? "/workspace");
      router.refresh();
    } catch {
      setErrorMessage(labels.invalidInviteBody);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form method="post" onSubmit={handleSubmit} className="stack-24" noValidate>
      {errorMessage ? <Message tone="error">{errorMessage}</Message> : null}

      <TextField
        id="join-full-name"
        name="fullName"
        type="text"
        autoComplete="name"
        label={labels.fullNameLabel}
        required
        requiredText={requiredText}
      />

      <SelectField
        id="join-language"
        name="language"
        label={labels.languageLabel}
        defaultValue={initialLocale}
        options={[
          { value: "en", label: "English" },
          { value: "hi", label: "हिन्दी" },
        ]}
      />

      <CheckboxField
        id="join-adult"
        name="adultConfirmed"
        label={labels.adultCheckLabel}
        {...(adultError ? { error: adultError } : {})}
        required
        onChange={(e) => {
          if (e.target.checked) setAdultError(null);
        }}
      />

      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>{labels.optionalConsentsLegend}</legend>
        <p className="muted-text">{labels.optionalConsentsHint}</p>
        <CheckboxField
          id="join-consent-phone"
          name="consentPhoneReminders"
          label={labels.consentPhoneRemindersLabel}
          onChange={(e) => setConsentPhoneReminders(e.target.checked)}
        />
        {consentPhoneReminders ? (
          <TextField
            id="join-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            label={labels.phoneOptionalLabel}
            hint={labels.phoneOptionalHint}
          />
        ) : null}
        <CheckboxField
          id="join-consent-speech"
          name="consentSpeechToText"
          label={labels.consentSpeechToTextLabel}
        />
      </fieldset>

      <div>
        <Button type="submit" disabled={busy}>
          {labels.joinButton}
        </Button>
      </div>
    </form>
  );
}
