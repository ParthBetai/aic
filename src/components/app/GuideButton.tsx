"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/Icon";
import type { Dictionary } from "@/i18n/en";
import { GUIDE_OFF, guideCookie, guideKey, seenPages } from "@/lib/guide";

// Fetched only when someone is shown around.
const fetchGuide = () => import("@/components/app/Guide");

export interface GuideButtonProps {
  userId: string;
  labels: Dictionary["guide"];
  failedText: string;
}

/** Shows someone around by itself the first time they open a page, and again whenever they ask. */
export function GuideButton({ userId, labels, failedText }: GuideButtonProps) {
  const page = guideKey(usePathname());
  const cookie = guideCookie(userId);
  const here = useRef(page);
  const [problem, setProblem] = useState("");
  const [open, setOpen] = useState<(Awaited<ReturnType<typeof fetchGuide>> & { page: string; welcome: boolean }) | null>(null);

  const start = useCallback(
    async (welcome: boolean) => {
      const { Guide } = await fetchGuide();
      // The person may have gone to another page while it was fetched.
      if (here.current === page) setOpen({ Guide, page, welcome });
    },
    [page]
  );

  useEffect(() => {
    here.current = page;
    // Once the page can be seen. Until then its parts may be on the way in, and hidden.
    const timer = setInterval(() => {
      if (!document.querySelector<HTMLElement>("main section[data-guide]")?.offsetParent) return;
      clearInterval(timer);
      const before = seenPages(cookie);
      if (before.includes(GUIDE_OFF) || before.includes(page)) return;
      // When it cannot be fetched, the page works without it, and the next visit tries again.
      start(before.length === 0).catch(() => undefined);
    }, 250);
    return () => {
      clearInterval(timer);
      setOpen(null);
    };
  }, [page, cookie, start]);

  return (
    <div className="help">
      <button type="button" id="guide-start" className="do" onClick={() => void start(true).catch(() => setProblem(failedText))}>
        <Icon name="help" />
        <span data-about={labels.items.start}>{labels.start}</span>
      </button>
      <p role="alert">{problem}</p>
      {/* Beside the page and not inside the header, so that it looks the same wherever the button is. */}
      {open?.page === page
        ? createPortal(
            <open.Guide labels={labels} welcome={open.welcome} page={page} cookie={cookie} onClose={() => setOpen(null)} />,
            document.body
          )
        : null}
    </div>
  );
}
