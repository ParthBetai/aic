"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { GuideButton } from "@/components/app/GuideButton";
import { Icon, type IconName } from "@/components/ui/Icon";
import type { Dictionary } from "@/i18n/en";
import { postJson } from "@/lib/post-json";
import { THEME_COOKIE, type Theme } from "@/lib/theme";
import { useWaiting } from "@/lib/waiting";

const A_YEAR = 31_536_000;

export interface RailProps {
  userId: string;
  links: ReadonlyArray<{ icon: IconName; href: string; label: string; about: string }>;
  /** Where the things that wait for this person are listed. */
  waiting: { href: string; label: string; about: string };
  /** AIC's own reports are written down when they leave the app. Other people print only what is theirs. */
  writesReports: boolean;
  theme: Theme;
  labels: Dictionary["frame"];
  guideLabels: Dictionary["guide"];
  failedText: string;
}

/** The bar down the side: a few things to do from anywhere, each with its name. */
export function Rail({ userId, links, waiting, writesReports, theme: first, labels, guideLabels, failedText }: RailProps) {
  const router = useRouter();
  const path = usePathname();
  const n = useWaiting();
  const [theme, setTheme] = useState(first);
  const [problem, setProblem] = useState("");

  const print = async () => {
    const answer = writesReports && path.startsWith("/reports") ? await postJson("/api/reports/export", {}, failedText) : {};
    setProblem(answer.error ?? "");
    if (!answer.error) window.print();
  };
  const other = theme === "dark" ? "light" : "dark";
  const changeTheme = () => {
    document.documentElement.dataset.theme = other;
    document.cookie = `${THEME_COOKIE}=${other}; path=/; max-age=${A_YEAR}; samesite=lax`;
    setTheme(other);
  };

  return (
    <nav className="rail" aria-label={labels.sideBar} data-guide={guideLabels.sideBar}>
      <div className="rail-inside">
        <ul>
          <li>
            <Link href={waiting.href} className="rail-item">
              <Icon name="bell" />
              <span data-about={waiting.about}>{waiting.label}</span>
              {n > 0 ? <span className="rail-count">{n}</span> : null}
            </Link>
          </li>
          {links.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className="rail-item">
                <Icon name={link.icon} />
                <span data-about={link.about}>{link.label}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div>
          <h2>{labels.thisPage}</h2>
          <ul>
            <li>
              <GuideButton userId={userId} labels={guideLabels} onFail={() => setProblem(failedText)} />
            </li>
            <li>
              <button type="button" className="rail-item" onClick={() => router.back()}>
                <Icon name="back" />
                <span data-about={guideLabels.items.back}>{labels.back}</span>
              </button>
            </li>
            <li>
              <button type="button" className="rail-item" onClick={() => void print()}>
                <Icon name="print" />
                <span data-about={guideLabels.items.print}>{labels.print}</span>
              </button>
            </li>
            <li>
              <button type="button" className="rail-item" onClick={changeTheme}>
                <Icon name={theme === "dark" ? "sun" : "moon"} />
                <span data-about={guideLabels.items[other]}>{labels[other]}</span>
              </button>
            </li>
          </ul>
          <p role="alert">{problem}</p>
        </div>
      </div>
    </nav>
  );
}
