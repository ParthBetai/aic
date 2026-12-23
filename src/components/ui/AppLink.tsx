import Link, { type LinkProps } from "next/link";
import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

export interface AppLinkProps extends LinkProps {
  children: ReactNode;
  className?: string;
  "aria-current"?: "true";
  "aria-label"?: string;
}

export function AppLink({ children, className, ...rest }: AppLinkProps) {
  const classes = [styles.link, className ?? ""].filter(Boolean).join(" ");
  return (
    <Link className={classes} {...rest}>
      {children}
    </Link>
  );
}
