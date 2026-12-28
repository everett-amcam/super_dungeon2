/**
 * What the scripted player actually does: npm run usage -- [runs] [class,class,class,class]
 * Counts each character's actions by world, to check the player is using a class the way a person would.
 */
import { content } from '../data/index';
import { worldOfWave } from '../engine/stats';
import { steadyPolicy } from './policy';
import { playRun } from './run';

const runs = Number(process.argv[2] ?? 50);
const parties = process.argv[3] ? [process.argv[3].split(',')] : content.targets.referenceParties;
for (const classIds of parties) {
  const counts = new Map<string, number[]>();
  for (let i = 0; i < runs; i++) {
    playRun(content, { classIds, seed: `sim-${i}`, policy: steadyPolicy, between: 'run-rules', observe: (start, events) => {
      const world = worldOfWave(start.wave, content.waves.wavesPerWorld);
      const classOf = new Map(start.party.map((p) => [p.id, p.classId]));
      for (const e of events) if (e.type === 'action' && classOf.has(e.actor)) {
        const key = `${classOf.get(e.actor)}: ${e.name}`;
        const row = counts.get(key) ?? content.waves.worlds.map(() => 0);
        row[world]!++;
        counts.set(key, row);
      }
    } });
  }
  console.log(`\n${classIds.join(', ')} (actions per run, by world)`);
  for (const [key, row] of [...counts].sort((a, b) => a[0].localeCompare(b[0]))) console.log(`  ${key.padEnd(28)} ${row.map((n) => (n / runs).toFixed(1).padStart(6)).join('')}`);
}
