/**
 * How far a scripted party gets: npm run survey -- [runs] [full-restore | nothing]
 * Each variant changes one thing, so its effect can be read off against "as built".
 * A first look for phase 3, not the balance pass.
 */
import { content } from '../data/index';
import type { Content } from '../engine/content';
import { steadyPolicy } from './policy';
import { playRun } from './run';

const runs = Number(process.argv[2] ?? 200);
const last = content.waves.worlds.length * content.waves.wavesPerWorld;
const parties = [
  ['barbarian', 'valkyrie', 'sorceress', 'bishop'], ['paladin', 'barbarian', 'sorceress', 'bishop'],
  ['paladin', 'monk', 'shaman', 'bishop'], ['ninja', 'sylvan', 'valkyrie', 'shaman'],
];
const variant = (change: (c: Content) => void): Content => { const c = structuredClone(content); change(c); return c; };
const variants: [string, Content][] = [
  ['as built', content],
  ['no Elites or Supports', variant((c) => { c.waves.compositions = c.waves.compositions.map((w) => w.replaceAll('S', 'W').replaceAll('E', 'B').replaceAll('K', 'C')); })],
  ['Elite Bruisers may use two heavy hits', variant((c) => { c.elite.maxAbilityUses.bruiser = 2; })],
  ['no Restore', variant((c) => { for (const k of c.classes) k.abilities = k.abilities.filter((a) => !a.id.startsWith('restore')); })],
];
for (const between of ['full-restore', 'nothing'] as const) {
  if (process.argv[3] && process.argv[3] !== between) continue;
  console.log(`\nBetween ordinary waves: ${between}`);
  for (const classIds of parties) for (const [name, data] of variants) {
    const cleared = Array.from({ length: runs }, (_, i) => playRun(data, { classIds, seed: `survey-${i}`, policy: steadyPolicy, between }).cleared).sort((a, b) => a - b);
    const past = (w: number) => `${Math.round((cleared.filter((c) => c >= w).length / runs) * 100)}%`;
    const ends = new Map<number, number>();
    for (const c of cleared) if (c < last) ends.set(c + 1, (ends.get(c + 1) ?? 0) + 1);
    const top = [...ends].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w, n]) => `${w} (${n})`).join(', ');
    console.log(`${classIds.join(', ')} | ${name} | median ${cleared[runs >> 1]} | cleared 15: ${past(15)}, 90: ${past(last)} | most losses at ${top || '-'}`);
  }
}
