"use client";

import { useDeviceValue, writeDevice } from "@/lib/device-store";

/** Startups and sessions a person keeps at the top. Only their ids, and only on this device, until they sign out. */
export function useStars(userId: string): { stars: ReadonlyArray<string>; toggle: (id: string) => void } {
  const key = `aic-stars:${userId}`;
  const stars = JSON.parse(useDeviceValue(key) ?? "[]") as string[];
  return {
    stars,
    toggle: (id) => writeDevice(key, JSON.stringify(stars.includes(id) ? stars.filter((one) => one !== id) : [...stars, id])),
  };
}
