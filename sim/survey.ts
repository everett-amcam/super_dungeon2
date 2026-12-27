/**
 * How far a scripted party gets: npm run survey -- [runs]
 * A first look for phase 3, not the balance pass.
 */
import { content } from '../data/index';
import { steadyPolicy } from './policy';
import { playRun } from './run';

const runs = Number(process.argv[2] ?? 200);
const parties = [
  ['barbarian', 'valkyrie', 'sorceress', 'bishop'], ['paladin', 'barbarian', 'sorceress', 'bishop'],
  ['paladin', 'monk', 'shaman', 'bishop'], ['ninja', 'sylvan', 'valkyrie', 'shaman'],
];
for (const between of ['nothing', 'full-restore'] as const) {
  console.log(`\nBetween ordinary waves: ${between}`);
  for (const classIds of parties) {
    const results = Array.from({ length: runs }, (_, i) => playRun(content, { classIds, seed: `survey-${i}`, policy: steadyPolicy, between }));
    const cleared = results.map((r) => r.cleared).sort((a, b) => a - b);
    const ends = new Map<number, number>();
    for (const r of results) if (r.cleared < 90) ends.set(r.cleared + 1, (ends.get(r.cleared + 1) ?? 0) + 1);
    const top = [...ends].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([w, n]) => `${w} (${Math.round((n / runs) * 100)}%)`).join(', ');
    const past = (w: number) => `${Math.round((cleared.filter((c) => c >= w).length / runs) * 100)}%`;
    console.log(`${classIds.join(', ')}: median ${cleared[runs >> 1]} waves, best ${cleared.at(-1)}; cleared 15: ${past(15)}, 30: ${past(30)}, 90: ${past(90)}; runs ended most at wave ${top || '-'}`);
  }
}
