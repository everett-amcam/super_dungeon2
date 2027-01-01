/**
 * Ordinary waves as a buffed, geared party meets them. The simulator's own runs wear no gear and buff
 * only for long fights, so they understate what late enemies face. Here the party plays the real run
 * layer, wears the gear it is offered, and whoever knows Empower keeps it on the two strongest attackers.
 *   npx tsx sim/geared.ts 200                                               the reference parties
 *   npx tsx sim/geared.ts 200 --party paladin,barbarian,sorceress,valkyrie --set archetypes.weakling.hpByWorld=[1,1,1,1,1,2]
 */
import { hpShareOf, mpShareOf } from './camp';
import { playGeared } from './geared-run';
import { withChanges } from './variant';

const args = process.argv.slice(2);
const values = (name: string): string[] => args.flatMap((a, i) => (a === `--${name}` && args[i + 1] !== undefined ? [args[i + 1] as string] : []));
const content = withChanges(values('set'));
const runs = Number(args[0] ?? 200);
const parties = values('party').length ? values('party').map((p) => p.split(',')) : content.targets.referenceParties;
const per = content.waves.wavesPerWorld, worlds = content.waves.worlds;

interface Tally { entered: number; won: number; rounds: number; waves: number; damage: number; foes: number; oneHit: number; hits: number; mpIn: number; bossIn: number; bossWon: number; bossHp: number; bossMp: number; bossRounds: number }
const blank = (): Tally => ({ entered: 0, won: 0, rounds: 0, waves: 0, damage: 0, foes: 0, oneHit: 0, hits: 0, mpIn: 0, bossIn: 0, bossWon: 0, bossHp: 0, bossMp: 0, bossRounds: 0 });

const pct = (n: number, of: number): string => (of ? `${Math.round((100 * n) / of)}%` : '-');
const avg = (n: number, of: number): string => (of ? (n / of).toFixed(1) : '-');

for (const classIds of parties) {
  const tally = worlds.map(blank);
  for (let i = 0; i < runs; i++) {
    playGeared(content, classIds, `geared-${i}`, ({ start, events, rounds, won }) => {
      const wave = start.wave, t = tally[Math.floor((wave - 1) / per)]!, boss = wave % per === 0;
      if (wave % per === 1) t.entered++;
      const foes = new Map(start.enemies.map((e) => [e.id, 0]));
      let damage = 0;
      for (const e of events) if (e.type === 'damage') { if (foes.has(e.target)) foes.set(e.target, foes.get(e.target)! + 1); else damage += e.amount; }
      if (boss) {
        t.bossIn++; t.bossRounds += rounds; t.bossHp += hpShareOf(start.party); t.bossMp += mpShareOf(start.party);
        if (won) { t.bossWon++; t.won++; }
      } else {
        t.waves++; t.mpIn += mpShareOf(start.party); t.rounds += rounds; t.damage += damage / start.party.reduce((s, p) => s + p.maxHp, 0);
        if (won) for (const n of foes.values()) { t.foes++; t.hits += n; if (n === 1) t.oneHit++; }
      }
    });
  }
  console.log(`\n${classIds.join(', ')}: ${runs} runs, ${pct(tally.at(-1)!.won, runs)} clear every wave`);
  console.table(worlds.map((w, i) => {
    const t = tally[i]!;
    return { world: w.name, cleared: pct(t.won, t.entered), 'fell to one hit': pct(t.oneHit, t.foes), 'hits each': avg(t.hits, t.foes), 'rounds a wave': avg(t.rounds, t.waves), 'HP lost a wave': pct(t.damage, t.waves), 'MP going in': pct(t.mpIn, t.waves), 'HP at boss': pct(t.bossHp, t.bossIn), 'MP at boss': pct(t.bossMp, t.bossIn), 'boss rounds': avg(t.bossRounds, t.bossIn), 'boss won': pct(t.bossWon, t.bossIn) };
  }));
}
