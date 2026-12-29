export const THEME_COOKIE = "aic_theme";
export type Theme = "light" | "dark";

/** Light until someone chooses dark. */
export const resolveTheme = (value: string | undefined): Theme => (value === "dark" ? "dark" : "light");
