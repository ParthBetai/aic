import Link, { type LinkProps } from "next/link";
import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

export interface ButtonLinkProps extends LinkProps {
  children: ReactNode;
  variant?: "primary" | "secondary";
  "aria-label"?: string;
}

export function ButtonLink({ children, variant = "primary", ...rest }: ButtonLinkProps) {
  const variantClass = variant === "primary" ? styles.buttonPrimary : styles.buttonSecondary;
  return (
    <Link className={`${styles.button} ${variantClass}`} {...rest}>
      {children}
    </Link>
  );
}
