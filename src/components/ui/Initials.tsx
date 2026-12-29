import { getInitials } from "@/lib/format";
import styles from "@/components/ui/initials.module.css";

export function Initials({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className={styles.initials}>
      {getInitials(name)}
    </span>
  );
}
