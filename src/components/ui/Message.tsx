import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

export type MessageTone = "info" | "success" | "warning" | "error";

const toneClass: Record<MessageTone, string> = {
  info: styles.messageInfo ?? "",
  success: styles.messageSuccess ?? "",
  warning: styles.messageWarning ?? "",
  error: styles.messageError ?? "",
};

export interface MessageProps {
  tone?: MessageTone;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
}

export function Message({ tone = "info", title, children, action }: MessageProps) {
  const role = tone === "error" || tone === "warning" ? "alert" : "status";
  return (
    <div role={role} className={`${styles.message} ${toneClass[tone]}`}>
      <div className={styles.messageBody}>
        {title ? <div className={styles.messageTitle}>{title}</div> : null}
        <div>{children}</div>
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}
