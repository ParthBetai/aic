export type IconName =
  | "back"
  | "forward"
  | "share"
  | "print"
  | "star"
  | "plus"
  | "device"
  | "data"
  | "calendar"
  | "send"
  | "alert"
  | "moon"
  | "sun"
  | "search"
  | "mail"
  | "bell"
  | "done"
  | "more"
  | "edit"
  | "people";

/** Refers to a drawing in IconSet, which the root layout puts on every page. */
export function Icon({ name, filled = false }: { name: IconName; filled?: boolean }) {
  return (
    <svg
      width="22"
      height="22"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={name === "more" ? 2.6 : 1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <use href={`#icon-${name}`} />
    </svg>
  );
}
