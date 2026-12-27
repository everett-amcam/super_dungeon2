import type { Content } from '../data/index';

/** The engine never imports data values. Whoever calls it passes the content in. */
export type { Content };

export function find<T extends { id: string }>(list: readonly T[], id: string): T {
  const found = list.find((entry) => entry.id === id);
  if (!found) throw new Error(`No entry with id "${id}"`);
  return found;
}

/** Rounds after dropping floating-point noise, so a value such as 31.5 always rounds the same way. */
export const roundClean = (n: number): number => Math.round(Number(n.toFixed(6)));
