"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import styles from "@/components/ui/ui.module.css";

export interface ConfirmDialogProps {
  triggerLabel: string;
  triggerVariant?: "primary" | "secondary" | "danger";
  title: string;
  body: string;
  keepLabel: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm?: () => void;
  extraContent?: ReactNode;
}

export function ConfirmDialog({
  triggerLabel,
  triggerVariant = "danger",
  title,
  body,
  keepLabel,
  confirmLabel,
  destructive = true,
  onConfirm,
  extraContent,
}: ConfirmDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      const value = dialog.returnValue;
      dialog.returnValue = "";
      if (value === "confirm" && onConfirm) {
        onConfirm();
      }
    };

    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, [onConfirm]);

  const openDialog = () => {
    dialogRef.current?.showModal();
  };

  return (
    <>
      <Button variant={triggerVariant} onClick={openDialog}>
        {triggerLabel}
      </Button>
      <dialog ref={dialogRef} aria-labelledby={titleId} className={styles.dialog}>
        <div className={styles.dialogContent}>
          <h1 id={titleId} className={styles.dialogTitle}>
            {title}
          </h1>
          <p>{body}</p>
          {extraContent}
          <form method="dialog" className={styles.dialogActions}>
            <Button variant="secondary" type="submit" value="cancel" autoFocus={destructive}>
              {keepLabel}
            </Button>
            <Button
              variant={destructive ? "dangerSolid" : "primary"}
              type="submit"
              value="confirm"
              autoFocus={!destructive}
            >
              {confirmLabel}
            </Button>
          </form>
        </div>
      </dialog>
    </>
  );
}
