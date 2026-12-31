import styles from "@/components/ui/ui.module.css";

interface Unit {
  one: string;
  many: string;
}

/** "5 sessions", for a link that says more to someone who only hears it. It has to hold the words that others see. */
export const unitOf = (n: number, unit: Unit) => `${n} ${n === 1 ? unit.one : unit.many}`;

/** "5 sessions", with the number large. None at all is grey. */
export function SessionCount({ n, unit }: { n: number; unit: Unit }) {
  return (
    <span className={n === 0 ? `${styles.count} ${styles.countNone}` : styles.count}>
      <strong>{n}</strong> <span>{n === 1 ? unit.one : unit.many}</span>
    </span>
  );
}
