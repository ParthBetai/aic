import Link, { type LinkProps } from "next/link";
import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

export interface ButtonLinkProps extends LinkProps {
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost";
  "aria-label"?: string;
}

export function ButtonLink({ children, variant = "primary", ...rest }: ButtonLinkProps) {
  const variantClass = { primary: styles.buttonPrimary, secondary: styles.buttonSecondary, ghost: styles.buttonGhost }[variant];
  return (
    <Link className={`${styles.button} ${variantClass}`} {...rest}>
      {children}
    </Link>
  );
}
