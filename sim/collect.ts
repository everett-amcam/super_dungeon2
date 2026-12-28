import type { Content } from '../engine/content';
import { find } from '../engine/content';
import { worldOfWave } from '../engine/stats';
import type { BattleEvent, BattleState } from '../engine/types';
import type { RunResult } from './run';

/** Sums over many runs of one party. Everything is a plain sum, so tallies from separate processes add together. */
export interface Tally {
  runs: number;
  /** Index w: runs that cleared exactly w waves. */
  cleared: number[];
  /** Index wave - 1. `hpStart` and the rest are sums over the runs that entered the wave. */
  waves: { entered: number; won: number; rounds: number; damageShare: number; hpStart: number; mpStart: number; knockedOut: number; tents: number }[];
  consumables: Record<string, number>;
  /** Key "world|enemy": party hits landed on enemies that died, and how many died. */
  kills: Record<string, { hits: number; count: number }>;
  /** Key "world|enemy|attack|group": share of the target's maximum HP removed by each enemy hit. */
  enemyHits: Record<string, { share: number; count: number }>;
}

export const emptyTally = (lastWave: number): Tally => ({
  runs: 0, cleared: Array.from({ length: lastWave + 1 }, () => 0),
  waves: Array.from({ length: lastWave }, () => ({ entered: 0, won: 0, rounds: 0, damageShare: 0, hpStart: 0, mpStart: 0, knockedOut: 0, tents: 0 })),
  consumables: {}, kills: {}, enemyHits: {},
});

const bump = <T extends Record<string, number>>(into: Record<string, T>, key: string, add: T): void => {
  const at = into[key];
  if (!at) { into[key] = { ...add }; return; }
  for (const k of Object.keys(add) as (keyof T)[]) (at as Record<keyof T, number>)[k] += add[k] as number;
};

export function tallyRun(tally: Tally, result: RunResult): void {
  tally.runs++;
  tally.cleared[result.cleared]!++;
  for (const w of result.waves) {
    const at = tally.waves[w.wave - 1]!;
    at.entered++; at.won += w.outcome === 'won' ? 1 : 0; at.rounds += w.rounds; at.damageShare += w.damageShare;
    at.hpStart += w.hpStart; at.mpStart += w.mpStart; at.knockedOut += w.knockedOut; at.tents += w.tent ? 1 : 0;
    if (w.consumable !== undefined) tally.consumables[w.consumable] = (tally.consumables[w.consumable] ?? 0) + 1;
  }
}

/** Reads one wave's events for hits to kill and for what each enemy hit cost its target. */
export function tallyWave(content: Content, tally: Tally, start: BattleState, events: readonly BattleEvent[]): void {
  const world = worldOfWave(start.wave, content.waves.wavesPerWorld);
  const { tanks, casters } = content.targets;
  const party = new Map(start.party.map((p) => [p.id, { maxHp: p.maxHp, group: tanks.includes(p.classId) ? 'tank' : casters.includes(p.classId) ? 'caster' : 'other' }]));
  const enemies = new Map(start.enemies.map((e) => [e.id, `${e.elite ? 'elite-' : ''}${find(content.enemies, e.enemyId).archetype}`]));
  const hits = new Map<string, number>(), acting = new Map<string, string>();
  for (const e of events) {
    if (e.type === 'action' && enemies.has(e.actor)) acting.set(e.actor, e.action);
    else if (e.type === 'ko' && enemies.has(e.target)) bump(tally.kills, `${world}|${enemies.get(e.target)}`, { hits: hits.get(e.target) ?? 0, count: 1 });
    else if (e.type === 'damage' && e.source !== null) {
      const victim = party.get(e.target), attacker = enemies.get(e.source);
      if (enemies.has(e.target) && party.has(e.source)) hits.set(e.target, (hits.get(e.target) ?? 0) + 1);
      else if (victim && attacker && e.kind !== 'poison') bump(tally.enemyHits, `${world}|${attacker}|${acting.get(e.source) ?? 'attack'}|${victim.group}`, { share: e.amount / victim.maxHp, count: 1 });
    }
  }
}

export function mergeTally(into: Tally, from: Tally): Tally {
  into.runs += from.runs;
  from.cleared.forEach((n, i) => { into.cleared[i]! += n; });
  from.waves.forEach((w, i) => { const at = into.waves[i]!; for (const k of Object.keys(w) as (keyof typeof w)[]) at[k] += w[k]; });
  for (const [k, n] of Object.entries(from.consumables)) into.consumables[k] = (into.consumables[k] ?? 0) + n;
  for (const [k, v] of Object.entries(from.kills)) bump(into.kills, k, v);
  for (const [k, v] of Object.entries(from.enemyHits)) bump(into.enemyHits, k, v);
  return into;
}
