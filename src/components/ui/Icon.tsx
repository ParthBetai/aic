export type IconName = "back" | "print" | "plus" | "calendar" | "send" | "help" | "moon" | "sun" | "search" | "bell" | "mic";

/** Refers to a drawing in IconSet, which the root layout puts on every page. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <use href={`#icon-${name}`} />
    </svg>
  );
}
