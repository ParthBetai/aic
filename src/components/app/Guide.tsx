"use client";

import { useEffect, useRef, useState } from "react";
import styles from "@/components/app/guide.module.css";
import { Button } from "@/components/ui/Button";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { GUIDE_OFF, seenPages } from "@/lib/guide";

interface Stop {
  title: string;
  text: string;
  /** Null for the greeting, which points at nothing. */
  part: HTMLElement | null;
  /** The words in this part and what each is for. Only the menu and the quick actions have them. */
  words?: ReadonlyArray<{ name: string; about: string }>;
}

const EDGE = 12;
/** Between the top of the window and the part that is shown. */
const ABOVE = 24;

function stopsOnPage(labels: Dictionary["guide"], welcome: boolean): Stop[] {
  const parts = [...document.querySelectorAll<HTMLElement>(welcome ? "[data-guide]" : "main section[data-guide]")];
  const isSeen = (part: HTMLElement) => part.getClientRects().length > 0;
  const stops = parts.filter(isSeen).map((part) => {
    const named = document.getElementById(part.getAttribute("aria-labelledby") ?? "");
    // The account and the menu button have no label of their own: they are called what is written in them.
    const title = named?.textContent ?? part.getAttribute("aria-label") ?? part.querySelector("span:not([aria-hidden])")?.textContent;
    // The menu button of a phone explains what it opens.
    const opens = (part.getAttribute("aria-controls") ?? "").split(" ").flatMap((id) => document.getElementById(id) ?? []);
    const from = opens.length > 0 ? opens : [part];
    const found = from.flatMap((place) => [...place.querySelectorAll<HTMLElement>("[data-about]")]);
    const words = found
      .filter((word) => opens.length > 0 || isSeen(word))
      .map((word) => ({
        name: word.textContent ?? "",
        about: word.dataset.about ?? "",
      }));
    return { part, title: title ?? "", text: part.dataset.guide ?? "", words };
  });
  if (!welcome) return stops;
  const again = document.getElementById("guide-start");
  const end =
    again && isSeen(again)
      ? { text: labels.finishText, part: again }
      : { text: labels.finishMenu, part: document.getElementById("menu-button") };
  return [{ title: labels.welcome, text: labels.welcomeText, part: null }, ...stops, { title: labels.finish, ...end }];
}

export interface GuideProps {
  labels: Dictionary["guide"];
  /** With a greeting, the menu and the quick actions as well. */
  welcome: boolean;
  /** What is explained, and where to write down that it was. */
  page: string;
  cookie: string;
  onClose: () => void;
}

/** Goes round the page one part at a time: the part gets a line around it, everything else goes dark, and a card says what it is for. */
export function Guide({ labels, welcome, page, cookie, onClose }: GuideProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [stops] = useState(() => stopsOnPage(labels, welcome));
  const [at, setAt] = useState(0);
  const [frame, setFrame] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const stop = stops[at];

  useEffect(() => {
    dialog.current?.showModal();
    // Room under the last part, so that each one can stand at the top while the card stays at the bottom.
    document.body.style.paddingBlockEnd = "100vh";
    return () => {
      document.body.style.paddingBlockEnd = "";
    };
  }, []);

  useEffect(() => {
    const part = stops[at]?.part;
    const place = () => {
      const box = part?.getBoundingClientRect();
      setFrame(box ? { top: box.top - EDGE, left: box.left - EDGE, width: box.width + 2 * EDGE, height: box.height + 2 * EDGE } : null);
    };
    if (part) window.scrollBy(0, part.getBoundingClientRect().top - ABOVE);
    place();
    heading.current?.focus();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [at, stops]);

  if (!stop) return null;
  const isLast = at === stops.length - 1;
  // At once. The browser tells of the closing a frame later, and the person may be on another page by then.
  const remember = (isDone: boolean) => {
    const pages = isDone ? [...new Set([...seenPages(cookie), page])].join("|") : GUIDE_OFF;
    document.cookie = `${cookie}=${pages}; path=/; max-age=31536000; samesite=lax`;
  };
  const end = () => {
    onClose();
    // Back to where the page starts, or to the part of it that was asked for.
    const part = document.getElementById(window.location.hash.slice(1));
    const target = part ?? document.querySelector<HTMLElement>("main h1");
    if (part) part.scrollIntoView();
    else window.scrollTo(0, 0);
    if (target && target.tabIndex < 0) target.tabIndex = -1;
    target?.focus({ preventScroll: true });
  };
  // Closed and not only taken away, so that the page behind it can be reached again at once.
  const close = (isDone: boolean) => {
    remember(isDone);
    dialog.current?.close();
  };
  return (
    <dialog ref={dialog} className={styles.guide} aria-labelledby="guide-heading" onCancel={() => remember(false)} onClose={end}>
      {frame ? <div className={styles.frame} style={frame} /> : null}
      <div className={`${styles.card} ${frame ? "" : styles.middle}`}>
        <p id="guide-step">{fill(labels.step, { n: at + 1, total: stops.length })}</p>
        <h2
          id="guide-heading"
          ref={heading}
          tabIndex={-1}
          aria-describedby={`guide-step guide-text${stop.words?.length ? " guide-words" : ""}`}
        >
          {stop.title}
        </h2>
        <p id="guide-text" className={styles.text}>
          {stop.text}
        </p>
        {stop.words?.length ? (
          <dl id="guide-words" className={styles.words}>
            {stop.words.map((word) => (
              <div key={word.name}>
                <dt>{word.name}</dt>
                <dd>{word.about}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <div className={styles.buttons}>
          <Button onClick={() => (isLast ? close(true) : setAt(at + 1))}>{isLast ? labels.done : labels.next}</Button>
          {at > 0 ? (
            <Button variant="secondary" onClick={() => setAt(at - 1)}>
              {labels.back}
            </Button>
          ) : null}
          {isLast ? null : (
            <Button variant="ghost" onClick={() => close(false)}>
              {labels.stop}
            </Button>
          )}
        </div>
      </div>
    </dialog>
  );
}
