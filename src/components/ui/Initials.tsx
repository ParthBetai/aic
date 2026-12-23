import { getInitials } from "@/lib/format";
import styles from "@/components/ui/ui.module.css";

export interface InitialsProps {
  name: string;
  warm?: boolean;
}

export function Initials({ name, warm = false }: InitialsProps) {
  return (
    <span
      aria-hidden="true"
      className={[styles.initials, warm ? styles.initialsWarm : ""].filter(Boolean).join(" ")}
    >
      {getInitials(name)}
    </span>
  );
}
