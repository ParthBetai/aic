/** One list for each person, so that the second one to use a computer is shown around too. It outlives signing out. */
export const guideCookie = (userId: string): string => `aic_guide_${userId.slice(-12)}`;

/** In place of the list, for someone who stopped the tour. */
export const GUIDE_OFF = "off";

/** One name for every page of a kind: /startups/123 and /startups/456 are explained once. */
export const guideKey = (path: string): string =>
  path
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "one")
    .replace(/^\/|[^a-z/-]/g, "")
    .replaceAll("/", ".");

/** The pages this person has been shown on this device. */
export const seenPages = (cookie: string): string[] =>
  (new RegExp(`${cookie}=([^;]*)`).exec(document.cookie)?.[1] ?? "").split("|").filter(Boolean);
