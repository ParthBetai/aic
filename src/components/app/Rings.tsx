import Link from "next/link";
import styles from "@/components/app/rings.module.css";

const RADIUS = 70;
const ROUND = 2 * Math.PI * RADIUS;
/** Under this share the coloured part is too short to carry its own name, which then stands in the middle. */
const SHORT = 0.24;

export interface Ring {
  key: string;
  name: string;
  /** Read aloud instead of the picture. */
  label: string;
  /** "3 of 9" */
  share: string;
  value: number;
  href: string;
}

/** Each ring is one part of the same total, and opens the list behind it. */
export function Rings({ rings, total }: { rings: ReadonlyArray<Ring>; total: number }) {
  return (
    <ul className={styles.rings}>
      {rings.map((ring, index) => {
        const part = total > 0 ? ring.value / total : 0;
        return (
          <li key={ring.key}>
            <Link href={ring.href} className={index % 2 === 0 ? styles.first : styles.second}>
              <span className="visually-hidden">{ring.label}</span>
              <svg viewBox="0 0 200 200" aria-hidden="true">
                <circle cx="100" cy="100" r={RADIUS} className={styles.track} />
                {part > 0 ? (
                  <circle
                    cx="100"
                    cy="100"
                    r={RADIUS}
                    className={styles.part}
                    strokeDasharray={`${part * ROUND} ${ROUND}`}
                    // The part grows both ways from the top, where its name is.
                    transform={`rotate(${-90 - part * 180} 100 100)`}
                  />
                ) : null}
              </svg>
              {part < SHORT ? null : (
                <span aria-hidden="true" className={styles.name}>
                  {ring.name}
                </span>
              )}
              <span aria-hidden="true" className={styles.bubble}>
                {ring.value}
              </span>
              <span aria-hidden="true" className={styles.share}>
                {part < SHORT ? <strong>{ring.name}</strong> : null}
                {ring.share}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
