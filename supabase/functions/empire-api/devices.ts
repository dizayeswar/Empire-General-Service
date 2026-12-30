// Which device a login is on (Users page: "2 mobiles, 1 PC"). Read from the browser's User-Agent.
import { AsyncLocalStorage } from "node:async_hooks";

export type DeviceKind = "mobile" | "pc" | "other";
export type Device = { kind: DeviceKind; label: string };

/** last_seen is written at most this often per login. */
export const SEEN_EVERY_MS = 10 * 60 * 1000;

const uaStore = new AsyncLocalStorage<string>();

export function runWithUserAgent<T>(ua: string, fn: () => Promise<T>): Promise<T> {
  return uaStore.run(ua, fn);
}

export function parseDevice(uaRaw: string): Device {
  const ua = String(uaRaw || "");
  if (/iPhone|iPod/i.test(ua)) return { kind: "mobile", label: "iPhone" };
  if (/iPad/i.test(ua)) return { kind: "mobile", label: "iPad" };
  if (/Android/i.test(ua)) {
    return { kind: "mobile", label: /Mobile/i.test(ua) ? "Android phone" : "Android tablet" };
  }
  if (!/^Mozilla\//i.test(ua)) return { kind: "other", label: "Program" };
  if (/Windows/i.test(ua)) return { kind: "pc", label: "Windows PC" };
  if (/CrOS/i.test(ua)) return { kind: "pc", label: "Chromebook" };
  if (/Macintosh/i.test(ua)) return { kind: "pc", label: "Mac" };
  if (/Linux|X11/i.test(ua)) return { kind: "pc", label: "Linux PC" };
  return { kind: "other", label: "Other device" };
}

/** Device of the request being answered; null when the caller sent no User-Agent. */
export function currentDevice(): Device | null {
  const ua = uaStore.getStore();
  return ua ? parseDevice(ua) : null;
}
