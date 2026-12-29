import type { ReactNode } from "react";

export interface TagProps {
  /** Red is kept for what somebody has to do something about. */
  tone?: "neutral" | "attention";
  children: ReactNode;
}

export function Tag({ tone = "neutral", children }: TagProps) {
  return <span className={tone === "attention" ? "tag tag-attention" : "tag"}>{children}</span>;
}
