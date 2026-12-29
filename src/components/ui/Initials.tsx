import { getInitials } from "@/lib/format";
import styles from "@/components/ui/initials.module.css";

const COLOURS = 6;
const colourOf = (name: string) => [...name].reduce((sum, letter) => sum + (letter.codePointAt(0) ?? 0), 0) % COLOURS;

export function Initials({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className={`${styles.initials} ${styles[`initials${colourOf(name)}`]}`}>
      {getInitials(name)}
    </span>
  );
}
