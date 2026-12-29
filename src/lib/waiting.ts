"use client";

import { useEffect, useSyncExternalStore } from "react";

let waiting = 0;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The frame stays when the page changes, so each page tells it afresh how many things wait. */
export function TellWaiting({ n }: { n: number }): null {
  useEffect(() => {
    waiting = n;
    listeners.forEach((listener) => listener());
  }, [n]);
  return null;
}

export const useWaiting = (): number => useSyncExternalStore(subscribe, () => waiting, () => 0);
