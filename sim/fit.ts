/**
 * Derives enemy HP curves from the hits-to-kill targets: HP = target hits x the reference hit.
 * An archetype's hpByWorld is divided out first, since the engine multiplies the curve by it.
 * Prints the curves that data/enemies.json should hold. Run it after changing a target,
 * a class's stats or an enemy's DEF, then copy the result and run `npm run check`.
 */
import { byId, content } from '../data/index';
import type { LinearCurve } from '../data/schema';
import { foe, hero, plainHit, wavesFor } from './measure';

type Term = keyof LinearCurve;
interface Row { base: number; perWave: number; perWorld: number; hp: number }

/** Least squares on relative error, so early waves count as much as late ones. */
function leastSquares(rows: Row[], terms: Term[]): LinearCurve {
  const n = terms.length;
  const m = terms.map((ti) => {
    const sum = (value: (r: Row) => number): number => rows.reduce((s, r) => s + (r[ti] * value(r)) / (r.hp * r.hp), 0);
    return [...terms.map((tj) => sum((r) => r[tj])), sum((r) => r.hp)];
  });
  for (let i = 0; i < n; i++) {
    const pivot = m[i]![i]!;
    m[i] = m[i]!.map((v) => v / pivot);
    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      const factor = m[k]![i]!;
      m[k] = m[k]!.map((v, j) => v - factor * m[i]![j]!);
    }
  }
  const curve: LinearCurve = { base: 0, perWave: 0, perWorld: 0 };
  terms.forEach((t, i) => { curve[t] = Number(m[i]![n]!.toFixed(1)); });
  return curve;
}

const { targets, waves } = content;
for (const { id, hpByWorld } of content.archetypes) {
  const goals = targets.partyHitsToKill[id];
  const rows = waves.worlds.flatMap((_, world) => wavesFor(id, world).map((wave) => ({
    base: 1, perWave: wave - 1, perWorld: world,
    hp: ((goals[world] ?? 0) / (hpByWorld[world] ?? 1)) * plainHit(hero(targets.referenceAttacker, wave), foe(id, wave)),
  })));
  // Bosses appear once per world, so wave and world say the same thing: keep only the world term.
  let curve = leastSquares(rows, wavesFor(id, 0).length === 1 ? ['base', 'perWorld'] : ['base', 'perWave', 'perWorld']);
  // Enemy HP should never drop on entering a new world.
  if (curve.perWorld < 0) curve = leastSquares(rows, ['base', 'perWave']);
  const now = byId(content.archetypes, id).curves.hp;
  const same = JSON.stringify(now) === JSON.stringify(curve);
  console.log(`${id.padEnd(9)} ${JSON.stringify(curve)}${same ? '   matches the data' : `   data has ${JSON.stringify(now)}`}`);
}
