/**
 * @license SPDX-License-Identifier: Apache-2.0
 *
 * Global Devnet/Mainnet network toggle state.
 * Lives in localStorage so it persists across sessions and page reloads.
 */

const STORAGE_KEY = 'mm_devnet_mode';

export interface DevnetContextValue {
  devnetMode: boolean;
  setDevnetMode: (next: boolean) => void;
  network: 'mainnet-beta' | 'devnet';
  rpcLabel: string;
}

let listeners: Array<(value: boolean) => void> = [];

let stored = false;
const storageRef = (globalThis as { localStorage?: { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void } }).localStorage;
if (storageRef) {
  try {
    stored = storageRef.getItem(STORAGE_KEY) === 'true';
  } catch {
    stored = false;
  }
}

export let devnetModeState = stored;

export function setDevnetModeGlobal(next: boolean): void {
  devnetModeState = next;
  const activeStorage = (globalThis as { localStorage?: { setItem: (k: string, v: string) => void } }).localStorage;
  try {
    activeStorage?.setItem(STORAGE_KEY, String(next));
  } catch {
    // Ignore storage errors
  }
  for (const fn of listeners) {
    try {
      fn(next);
    } catch {
      // Ignore listener errors
    }
  }
}

export function subscribeDevnet(fn: (value: boolean) => void): () => void {
  listeners.push(fn);
  return () => {
    listeners = listeners.filter((f) => f !== fn);
  };
}

export function getDevnetMode(): boolean {
  return devnetModeState;
}

export function getNetwork(): 'mainnet-beta' | 'devnet' {
  return devnetModeState ? 'devnet' : 'mainnet-beta';
}
