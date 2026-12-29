"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { WaitingLink, type WaitingLinkProps } from "@/components/app/WaitingLink";
import type { IconName } from "@/components/ui/Icon";
import { RoundButton, RoundLink } from "@/components/ui/Round";
import type { Dictionary } from "@/i18n/en";
import { postJson } from "@/lib/post-json";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

const A_YEAR = 31_536_000;

export interface RailProps {
  links: ReadonlyArray<{ icon: IconName; href: string; label: string }>;
  late: WaitingLinkProps;
  /** AIC's own reports are written down when they leave the app. Other people print only what is theirs. */
  writesReports: boolean;
  theme: Theme;
  labels: Dictionary["frame"];
  failedText: string;
}

/** The buttons down the side: the same on every page, and each one does something there. */
export function Rail({ links, late, writesReports, theme: first, labels, failedText }: RailProps) {
  const router = useRouter();
  const path = usePathname();
  const [theme, setTheme] = useState(first);
  const [told, setTold] = useState("");

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setTold(labels.shared);
    } catch {
      setTold(labels.shareFailed);
    }
    setTimeout(() => setTold(""), 5000);
  };
  const print = async () => {
    const answer = writesReports && path.startsWith("/reports") ? await postJson("/api/reports/export", {}, failedText) : {};
    if (answer.error) setTold(answer.error);
    else window.print();
  };
  const choose = (next: Theme) => {
    document.documentElement.dataset.theme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=${A_YEAR}; samesite=lax${window.location.protocol === "https:" ? "; secure" : ""}`;
    setTheme(next);
  };

  return (
    <nav className="rail" aria-label={labels.buttons}>
      <RoundButton icon="back" label={labels.back} onClick={() => router.back()} />
      <RoundButton icon="share" label={labels.share} onClick={() => void share()} />
      <RoundButton icon="print" label={labels.print} onClick={() => void print()} />
      {links.map((link) => (
        <RoundLink key={link.icon} {...link} />
      ))}
      <WaitingLink {...late} />
      <div className="rail-end">
        <RoundButton icon="moon" label={labels.dark} line aria-pressed={theme === "dark"} onClick={() => choose("dark")} />
        <RoundButton icon="sun" label={labels.light} line aria-pressed={theme === "light"} onClick={() => choose("light")} />
      </div>
      <p role="status" className={told ? "toast" : "visually-hidden"}>
        {told}
      </p>
    </nav>
  );
}
