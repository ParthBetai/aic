import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

export interface PanelProps {
  children: ReactNode;
  padding?: 16 | 24 | 32;
  className?: string;
}

const padClass: Record<16 | 24 | 32, string> = {
  16: styles.panelPad16 ?? "",
  24: styles.panelPad24 ?? "",
  32: styles.panelPad32 ?? "",
};

export function Panel({ children, padding = 24, className }: PanelProps) {
  const classes = [styles.panel, padClass[padding], className ?? ""].filter(Boolean).join(" ");
  return <div className={classes}>{children}</div>;
}
