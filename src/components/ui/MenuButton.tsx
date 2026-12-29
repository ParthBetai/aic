"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { useWaiting } from "@/lib/waiting";

/** On a phone the menu and the side bar open in place of the page. Styles do the showing, and show this button only there. */
export function MenuButton({ open: openText, close, guide }: { open: string; close: string; guide: string }) {
  const path = usePathname();
  const n = useWaiting();
  /** Where it was opened. On another page it is closed again. */
  const [openAt, setOpenAt] = useState<string | null>(null);
  const isOpen = openAt === path;
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenAt(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);
  return (
    <button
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
      {n > 0 && !isOpen ? <span className="rail-count">{n}</span> : null}
    </button>
  );
}
