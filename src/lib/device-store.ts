"use client";

import { useSyncExternalStore } from "react";

// Memory comes first so the page keeps working when the browser refuses storage.
const memory = new Map<string, string | null>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function readDevice(key: string): string | null {
  if (!memory.has(key)) {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(key);
    } catch {
      // Storage is blocked: start empty.
    }
    memory.set(key, stored);
  }
  return memory.get(key) ?? null;
}

/** Returns false when the value could not be kept on the device and lives only in this page. */
export function writeDevice(key: string, value: string | null): boolean {
  memory.set(key, value);
  let kept = true;
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    kept = false;
  }
  notify();
  return kept;
}

/** Everything this app keeps on the device goes at sign out. */
export function clearDevice(): void {
  memory.clear();
  try {
    window.localStorage.clear();
  } catch {
    // Nothing was stored if storage is blocked.
  }
  notify();
}

function onOtherTab(event: StorageEvent): void {
  if (event.key === null) memory.clear();
  else memory.set(event.key, event.newValue);
  notify();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onOtherTab);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onOtherTab);
  };
}

export function useDeviceValue(key: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => readDevice(key),
    () => null
  );
}

/** The first key with this beginning that still holds something, or null. */
export function useDeviceKey(prefix: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => {
      let stored: string[] = [];
      try {
        stored = Object.keys(window.localStorage);
      } catch {
        // Storage is blocked: only this page's memory counts.
      }
      const held = [...stored, ...memory.keys()].filter((key) => key.startsWith(prefix) && readDevice(key) !== null);
      return held.sort()[0] ?? null;
    },
    () => null
  );
}
