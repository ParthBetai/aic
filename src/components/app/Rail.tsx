"use client";

import Link from "next/link";
import { useState } from "react";
import { GuideButton } from "@/components/app/GuideButton";
import { Icon, type IconName } from "@/components/ui/Icon";
import type { Dictionary } from "@/i18n/en";
import { useWaiting } from "@/lib/waiting";

export interface RailProps {
  userId: string;
  links: ReadonlyArray<{ icon: IconName; href: string; label: string; about: string }>;
  /** Where the things that wait for this person are listed. */
  waiting: { href: string; label: string; about: string };
  label: string;
  guideLabels: Dictionary["guide"];
  failedText: string;
}

/** Down the side: the few things to do from anywhere, each with its name. */
export function Rail({ userId, links, waiting, label, guideLabels, failedText }: RailProps) {
  const n = useWaiting();
  const [problem, setProblem] = useState("");
  return (
    <nav id="side-bar" className="rail" aria-label={label} data-guide={guideLabels.sideBar}>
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
          <GuideButton userId={userId} labels={guideLabels} onFail={() => setProblem(failedText)} />
          <p role="alert">{problem}</p>
        </div>
      </div>
    </nav>
  );
}
