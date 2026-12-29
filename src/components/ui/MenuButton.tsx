"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { useWaiting } from "@/lib/waiting";

export interface MenuButtonProps {
  open: string;
  close: string;
  /** What the red number counts, for someone who only hears it. */
  waiting: string;
  guide: string;
}

/** On a phone the menu and the side bar open in place of the page. Styles do the showing, and show this button only there. */
export function MenuButton({ open: openText, close, waiting, guide }: MenuButtonProps) {
  const path = usePathname();
  const n = useWaiting();
  const button = useRef<HTMLButtonElement>(null);
  /** Where it was opened. On another page it is closed again. */
  const [openAt, setOpenAt] = useState<string | null>(null);
  const isOpen = openAt === path;
  useEffect(() => {
    if (!isOpen) return;
    // The words come before the button in the page, so a keyboard would pass them by.
    document.querySelector<HTMLElement>("#main-menu a")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpenAt(null);
      button.current?.focus();
    };
    // A word can lead to this same page, and the walkthrough explains it. So the page is back before the press is dealt with.
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("#main-menu a, #side-bar a, #guide-start")) setOpenAt(null);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", onClick, true);
    };
  }, [isOpen]);
  return (
    <button
      ref={button}
      type="button"
      id="menu-button"
      className="menu-button"
      aria-expanded={isOpen}
      aria-controls="main-menu side-bar"
      data-guide={guide}
      onClick={() => setOpenAt(isOpen ? null : path)}
    >
      <Icon name="menu" />
      <span>{isOpen ? close : openText}</span>
      {n > 0 && !isOpen ? (
        <span className="rail-count">
          <span className="visually-hidden">{waiting} </span>
          {n}
        </span>
      ) : null}
    </button>
  );
}
