import { useSyncExternalStore } from "react";

const noSubscription = () => () => {};

/** False until the page can act on a press. Before that the browser would send the form itself and lose what was typed. */
export const useReady = () => useSyncExternalStore(noSubscription, () => true, () => false);
