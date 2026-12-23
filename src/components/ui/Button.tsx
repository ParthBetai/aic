import type { ButtonHTMLAttributes } from "react";
import styles from "@/components/ui/ui.module.css";

export type ButtonVariant = "primary" | "secondary" | "danger" | "dangerSolid" | "ghost";
export type ButtonSize = "default" | "large";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClass: Record<ButtonVariant, string> = {
  primary: styles.buttonPrimary ?? "",
  secondary: styles.buttonSecondary ?? "",
  danger: styles.buttonDanger ?? "",
  dangerSolid: styles.buttonDangerSolid ?? "",
  ghost: styles.buttonGhost ?? "",
};

export function Button({
  variant = "primary",
  size = "default",
  type = "button",
  className,
  children,
  ...rest
}: ButtonProps) {
  const classes = [
    styles.button,
    variantClass[variant],
    size === "large" ? styles.buttonLarge : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  );
}
