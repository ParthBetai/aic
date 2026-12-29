export type IconName = "back" | "plus" | "calendar" | "send" | "help" | "moon" | "sun" | "bell" | "mic" | "menu";

/** Refers to a drawing in IconSet, which the root layout puts on every page. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <use href={`#icon-${name}`} />
    </svg>
  );
}
