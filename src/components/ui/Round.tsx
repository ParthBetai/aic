import Link, { type LinkProps } from "next/link";
import type { ComponentPropsWithRef } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import styles from "@/components/ui/ui.module.css";

interface Shape {
  icon: IconName;
  /** Its name for a screen reader, and what appears beside it for everyone else. */
  label: string;
  /** An outline, for buttons on a panel. */
  line?: boolean;
  /** Something is waiting there. The label must say so too. */
  dot?: boolean;
}

const shape = (line = false, on = false) =>
  [styles.round, line ? styles.roundLine : "", on ? styles.roundOn : ""].filter(Boolean).join(" ");

export function RoundLink({ icon, label, line, dot = false, ...rest }: Shape & LinkProps) {
  return (
    <Link className={shape(line)} aria-label={label} {...rest}>
      <Icon name={icon} />
      {dot ? <span className="dot" /> : null}
    </Link>
  );
}

export function RoundButton({ icon, label, line, dot = false, ...rest }: Shape & Omit<ComponentPropsWithRef<"button">, "children">) {
  return (
    <button type="button" className={shape(line, rest["aria-pressed"] === true)} aria-label={label} {...rest}>
      <Icon name={icon} filled={icon === "star" && rest["aria-pressed"] === true} />
      {dot ? <span className="dot" /> : null}
    </button>
  );
}
