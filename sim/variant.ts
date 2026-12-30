import { content as real } from '../data/index';
import type { Content } from '../engine/content';

/** `combat.bossBreathMaxHpShare=0.2`, or a JSON value after the equals sign. */
export function withChanges(sets: string[]): Content {
  const c = structuredClone(real);
  for (const set of sets) {
    const [path, raw] = [set.slice(0, set.indexOf('=')), set.slice(set.indexOf('=') + 1)];
    const steps = path.split('.'), last = steps.pop() as string;
    let at: Record<string, unknown> = c as unknown as Record<string, unknown>;
    for (const step of steps) at = (Array.isArray(at) && !/^\d+$/.test(step) ? (at as { id: string }[]).find((e) => e.id === step) : at[step]) as Record<string, unknown>;
    if (at === undefined || !(last in at)) throw new Error(`Nothing at ${path}`);
    at[last] = JSON.parse(raw);
  }
  return c;
}
