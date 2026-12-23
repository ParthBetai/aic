import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

export type TagTone = "neutral" | "attention" | "active" | "error";

const toneClass: Record<TagTone, string> = {
  neutral: styles.tagNeutral ?? "",
  attention: styles.tagAttention ?? "",
  active: styles.tagActive ?? "",
  error: styles.tagError ?? "",
};

export interface TagProps {
  tone?: TagTone;
  children: ReactNode;
}

export function Tag({ tone = "neutral", children }: TagProps) {
  return <span className={`${styles.tag} ${toneClass[tone]}`}>{children}</span>;
}
