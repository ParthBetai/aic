import { getInitials } from "@/lib/format";
import styles from "@/components/ui/initials.module.css";

/** A person on rose, a startup on sand. The name itself always stands beside it. */
export function Initials({ name, kind = "person" }: { name: string; kind?: "person" | "startup" }) {
  return (
    <span aria-hidden="true" className={kind === "startup" ? `${styles.initials} ${styles.startup}` : styles.initials}>
      {getInitials(name)}
    </span>
  );
}
