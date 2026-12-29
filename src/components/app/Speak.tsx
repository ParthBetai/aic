"use client";

import { useEffect, useRef, useState } from "react";
import { Button, type ButtonSize } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { SelectField } from "@/components/ui/SelectField";
import styles from "@/components/ui/ui.module.css";
import { SPEECH_LOCALES, SPEECH_SERVICE_PLACEHOLDER, type SpeechLocale } from "@/config/app";
import type { suggestAction } from "@/features/sessions/suggest-action";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { useDeviceValue, writeDevice } from "@/lib/device-store";
import { postJson } from "@/lib/post-json";

const LONGEST_MS = 120_000;
/** Below this a room is quiet, so the bar stays still. */
const QUIET = 0.01;
const LANGUAGE_KEY = "aic-speech-language";
const LANGUAGES: Record<SpeechLocale, string> = { en: "English", hi: "हिन्दी", bn: "বাংলা" };

export interface SpeakProps {
  /** Null when AIC has no speech service. Then there is nothing to show and typing is the only way. */
  speech: { allowed: boolean } | null;
  /** Receives the words, and what can guess an action from them. Nothing is saved until the page puts it in front of the person. */
  onWords: (words: string, suggest?: typeof suggestAction) => void;
  /** While true, leaving the page would lose what was said. */
  onBusy: (busy: boolean) => void;
  disabled?: boolean;
  size?: ButtonSize;
  dict: Pick<Dictionary, "speech" | "errors" | "brand">;
}

const toBase64 = (audio: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("The recording could not be read"));
    reader.readAsDataURL(audio);
  });

export function Speak({ speech, onWords, onBusy, disabled = false, size = "default", dict }: SpeakProps) {
  const text = dict.speech;
  const [allowed, setAllowed] = useState(speech?.allowed ?? false);
  const [state, setState] = useState<"ready" | "asking" | "opening" | "listening" | "working">("ready");
  const [message, setMessage] = useState("");
  const chosen = useDeviceValue(LANGUAGE_KEY);
  const language = SPEECH_LOCALES.find((locale) => locale === chosen) ?? (dict.brand.dateLocale.startsWith("hi") ? "hi" : "en");
  const bar = useRef<HTMLDivElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const speak = useRef<HTMLButtonElement>(null);
  const before = useRef(state);
  /** Ends the recording. True keeps it to be turned into words, false throws it away. */
  const stop = useRef<((keep: boolean) => void) | null>(null);
  const gone = useRef(false);
  // The words can arrive after more typing, so they go to the newest version of the page.
  const deliver = useRef(onWords);
  useEffect(() => {
    deliver.current = onWords;
  });
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      stop.current?.(false);
    };
  }, []);
  useEffect(() => {
    // Each state takes the place of the button that was pressed, so the focus moves on with it.
    if (state === "listening") done.current?.focus();
    if (state === "asking") question.current?.focus();
    const lost = document.activeElement === document.body;
    if (state === "ready" && before.current !== "ready" && lost) speak.current?.focus();
    before.current = state;
  }, [state]);
  const busy = state === "opening" || state === "listening" || state === "working";
  useEffect(() => onBusy(busy), [busy, onBusy]);

  if (!speech) return null;

  const answer = async (agreed: boolean) => {
    const result = await postJson("/api/consents", { purpose: "speech_to_text", agreed }, dict.errors.noAnswer);
    if (!result.error) setAllowed(agreed);
    setState("ready");
    setMessage(result.error ?? (agreed ? text.nowOn : text.staysOff));
  };

  const send = async (audio: Blob) => {
    setState("working");
    setMessage(text.working);
    const encoded = await toBase64(audio).catch(() => "");
    const [result, suggest] = await Promise.all([
      postJson<{ words?: string }>("/api/speech", { audio: encoded, type: audio.type, language }, dict.errors.speechFailed),
      // Fetched only for someone who speaks. Without it their words still arrive.
      import("@/features/sessions/suggest-action").then((module) => module.suggestAction, () => undefined),
    ]);
    if (gone.current) return;
    if (result.field === "speech_to_text") setAllowed(false);
    if (result.words) deliver.current(result.words, suggest);
    setMessage(result.words ? text.added : (result.error ?? dict.errors.speechFailed));
    setState("ready");
  };

  const listen = async () => {
    if (!navigator.onLine) {
      setMessage(text.offline);
      return;
    }
    // The browser may take a moment, or ask first. A second press must not open the microphone twice.
    setState("opening");
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 24_000 });
      const context = new AudioContext();
      const meter = context.createAnalyser();
      context.createMediaStreamSource(stream).connect(meter);
      const samples = new Float32Array(meter.fftSize);
      const pieces: Blob[] = [];
      // A headset that is switched off ends the recording by itself. What was said until then counts.
      let keep = true;
      let frame = 0;
      const follow = () => {
        meter.getFloatTimeDomainData(samples);
        const loudness = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
        if (bar.current) bar.current.style.transform = `scaleX(${loudness < QUIET ? 0 : Math.min(1, loudness * 4)})`;
        frame = requestAnimationFrame(follow);
      };
      const end = (wanted: boolean) => {
        keep = wanted;
        if (recorder.state !== "inactive") recorder.stop();
      };
      const longest = setTimeout(() => end(true), LONGEST_MS);
      const microphone = stream;
      recorder.ondataavailable = (event) => pieces.push(event.data);
      recorder.onstop = () => {
        clearTimeout(longest);
        cancelAnimationFrame(frame);
        microphone.getTracks().forEach((track) => track.stop());
        void context.close();
        stop.current = null;
        if (keep) void send(new Blob(pieces, { type: recorder.mimeType }));
        else if (!gone.current) {
          setState("ready");
          setMessage(text.cancelled);
        }
      };
      stop.current = end;
      recorder.start();
      // The person may have left while the browser was asking about the microphone.
      if (gone.current) {
        stop.current(false);
        return;
      }
      setMessage("");
      setState("listening");
      follow();
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      setState("ready");
      setMessage(text.blocked);
    }
  };

  return (
    <div className="stack-8">
      {state === "listening" ? (
        <>
          <p className={styles.label} role="status">
            {text.listening}
          </p>
          <div className={styles.level} aria-hidden="true">
            <div ref={bar} className={styles.levelBar} />
          </div>
          <div className="row-wrap">
            <Button ref={done} variant="secondary" size={size} onClick={() => stop.current?.(true)}>
              {text.done}
            </Button>
            <Button variant="secondary" size={size} onClick={() => stop.current?.(false)}>
              {text.cancel}
            </Button>
          </div>
        </>
      ) : state === "asking" ? (
        <section className="stack-12" aria-label={text.askTitle}>
          <h2 ref={question} tabIndex={-1}>
            {text.askTitle}
          </h2>
          <p>{fill(text.askBody, { service: SPEECH_SERVICE_PLACEHOLDER })}</p>
          <div className="row-wrap">
            <Button variant="secondary" size={size} onClick={() => void answer(true)}>
              {text.askYes}
            </Button>
            <Button variant="secondary" size={size} onClick={() => void answer(false)}>
              {text.askNo}
            </Button>
          </div>
        </section>
      ) : (
        <div className={styles.speakRow}>
          <SelectField
            id="speech-language"
            label={text.language}
            options={SPEECH_LOCALES.map((locale) => ({ value: locale, label: LANGUAGES[locale] }))}
            value={language}
            onChange={(event) => writeDevice(LANGUAGE_KEY, event.target.value)}
          />
          <Button
            ref={speak}
            variant="secondary"
            size={size}
            disabled={disabled || busy}
            onClick={() => {
              if (allowed) void listen();
              else {
                setMessage("");
                setState("asking");
              }
            }}
          >
            <Icon name="mic" />
            {text.speak}
          </Button>
        </div>
      )}
      {message ? (
        <p role="status" className="muted-text">
          {message}
        </p>
      ) : null}
    </div>
  );
}
