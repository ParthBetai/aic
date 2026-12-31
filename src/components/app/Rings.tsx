import Link from "next/link";
import styles from "@/components/app/rings.module.css";

const RADIUS = 82;
const ROUND = 2 * Math.PI * RADIUS;

export interface Ring {
  key: string;
  name: string;
  /** "3 of 9 sessions" */
  share: string;
  value: number;
  href: string;
}

/** Each ring is one part of the same total, and opens the list behind it. */
export function Rings({ rings, total }: { rings: ReadonlyArray<Ring>; total: number }) {
  return (
    <ul className={styles.rings}>
      {rings.map((ring) => (
        <li key={ring.key}>
          <Link href={ring.href}>
            <span aria-hidden="true" className={styles.ring}>
              <svg viewBox="13 13 174 174">
                <circle cx="100" cy="100" r={RADIUS} />
                {ring.value > 0 ? (
                  <circle
                    cx="100"
                    cy="100"
                    r={RADIUS}
                    className={styles.part}
                    strokeDasharray={`${(ring.value / total) * ROUND} ${ROUND}`}
                    transform="rotate(-90 100 100)"
                  />
                ) : null}
              </svg>
              <strong>{ring.value}</strong>
            </span>
            <span>
              <strong>{ring.name}</strong> {ring.share}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
