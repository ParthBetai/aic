"use client";

import { useEffect, useSyncExternalStore } from "react";

export interface WaitingCounts {
  all: number;
  requests: number;
  late: number;
}

const NOTHING: WaitingCounts = { all: 0, requests: 0, late: 0 };
let counts = NOTHING;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The frame stays when the page changes, so each page tells it afresh what is waiting. */
export function TellWaiting({ all, requests, late }: WaitingCounts): null {
  useEffect(() => {
    counts = { all, requests, late };
    listeners.forEach((listener) => listener());
  }, [all, requests, late]);
  return null;
}

export const useWaiting = (): WaitingCounts =>
  useSyncExternalStore(
    subscribe,
    () => counts,
    () => NOTHING
  );
