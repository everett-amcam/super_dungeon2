/**
 * Ordinary waves as a buffed, geared party meets them. The simulator's own runs wear no gear and buff
 * only for long fights, so they understate what late enemies face. Here the party plays the real run
 * layer, wears the gear it is offered, and whoever knows Empower keeps it on the two strongest attackers.
 *   npx tsx sim/geared.ts 200                                               the reference parties
 *   npx tsx sim/geared.ts 200 --party paladin,barbarian,sorceress,valkyrie --set archetypes.weakling.hpByWorld=[1,1,1,1,1,2]
 */
import { act, newGame, startRun, type Game, type RunAction } from '../engine/run';
import { choicesFor } from '../engine/battle';
import type { Content } from '../engine/content';
import { hpShareOf, mpShareOf, steadyCamp } from './camp';
import { steadyPolicy, type Policy } from './policy';
import { withChanges } from './variant';

const args = process.argv.slice(2);
const values = (name: string): string[] => args.flatMap((a, i) => (a === `--${name}` && args[i + 1] !== undefined ? [args[i + 1] as string] : []));
const content = withChanges(values('set'));
const runs = Number(args[0] ?? 200);
const parties = values('party').length ? values('party').map((p) => p.split(',')) : content.targets.referenceParties;
const per = content.waves.wavesPerWorld, worlds = content.waves.worlds;

/** The steady player, except that a caster of Empower with nothing urgent to do casts it on the first of the two strongest attackers who lacks it. */
const empowering: Policy = (c, state) => {
  const planned = new Set<string>();
  const strongest = state.party.filter((p) => p.hp > 0).sort((a, b) => b.str - a.str).slice(0, 2);
  return steadyPolicy(c, state).map((command) => {
    const chosen = c.actions.find((a) => a.id === command.ability)!;
    const urgent = chosen.kind === 'special' || chosen.effects.some((e) => e.do === 'heal' || e.do === 'heal-share' || e.do === 'empower');
    const buff = choicesFor(c, state, command.actor).filter((x) => x.ability.effects.length === 1 && x.ability.effects[0]!.do === 'empower').sort((a, b) => b.ability.mpCost - a.ability.mpCost)[0];
    const target = strongest.find((p) => !planned.has(p.id) && !p.statuses.some((s) => s.type === 'empower'));
    if (urgent || !buff || !target) return command;
    planned.add(target.id);
    return { actor: command.actor, ability: buff.ability.id, target: target.id };
  });
};

/** Wears an offered item on whoever gains most from it, counting only the attack stat, DEF, MND and HP they use. Otherwise throws it away. */
function pickGear(c: Content, game: Game, options: string[]): Game {
  const run = game.run!;
  const worth = (id: string | null, caster: boolean): number => {
    const b = id === null ? {} : c.items.find((i) => i.id === id)!.bonuses;
    return (caster ? b.int ?? 0 : b.str ?? 0) * 2 + (b.def ?? 0) + (b.mnd ?? 0) + (b.maxHp ?? 0) / c.itemBudget.hpPerPoint;
  };
  const ideas = options.flatMap((option) => run.party.map((m) => {
    const slot = c.items.find((i) => i.id === option)!.slot, caster = m.int > m.str;
    return { option, id: m.id, gain: worth(option, caster) - worth(run.equipment[m.id]![slot], caster) };
  })).filter((i) => i.gain > 0).sort((a, b) => b.gain - a.gain);
  for (const { option, id } of ideas) {
    // Refused when the class cannot wear it. Whatever comes off is thrown away: this run has no use for a stash.
    try {
      const next = act(c, game, { type: 'take-reward', option, equip: { character: id } } as RunAction).game;
      return { ...next, stash: [] };
    } catch { /* try the next idea */ }
  }
  return { ...act(c, game, { type: 'take-reward', option: options[0]! } as RunAction).game, stash: [] };
}

interface Tally { entered: number; won: number; rounds: number; waves: number; damage: number; foes: number; oneHit: number; hits: number; mpIn: number; bossIn: number; bossWon: number; bossHp: number; bossMp: number; bossRounds: number }
const blank = (): Tally => ({ entered: 0, won: 0, rounds: 0, waves: 0, damage: 0, foes: 0, oneHit: 0, hits: 0, mpIn: 0, bossIn: 0, bossWon: 0, bossHp: 0, bossMp: 0, bossRounds: 0 });

const pct = (n: number, of: number): string => (of ? `${Math.round((100 * n) / of)}%` : '-');
const avg = (n: number, of: number): string => (of ? (n / of).toFixed(1) : '-');

for (const classIds of parties) {
  const tally = worlds.map(blank);
  for (let i = 0; i < runs; i++) {
    let game = startRun(content, newGame(), { classIds, seed: `geared-${i}` }).game;
    while (game.run && game.run.phase !== 'over' && game.run.phase !== 'victory') {
      const run = game.run, offer = run.offers[0];
      if (run.phase === 'reward' && offer?.kind === 'gear') { game = pickGear(content, game, offer.options); continue; }
      const camp = (offered: readonly string[]) => steadyCamp(content, run.party, { offered, tents: run.tents, bossNext: run.wave % per === per - 1 });
      if (run.phase === 'reward') { game = act(content, game, { type: 'take-reward', option: camp(offer!.options).consumable! }).game; continue; }
      if (run.phase === 'camp' && !run.tentPitched && camp([]).tent) { game = act(content, game, { type: 'pitch-tent' }).game; continue; }
      game = act(content, game, { type: 'next-wave' }).game;
      const start = game.run!.battle!, wave = start.wave, t = tally[Math.floor((wave - 1) / per)]!, boss = wave % per === 0;
      if (wave % per === 1) t.entered++;
      const foes = new Map(start.enemies.map((e) => [e.id, 0]));
      let rounds = 0, damage = 0;
      while (game.run?.battle) {
        const step = act(content, game, { type: 'round', commands: empowering(content, game.run.battle) });
        for (const e of step.events) if (e.type === 'damage') { if (foes.has(e.target)) foes.set(e.target, foes.get(e.target)! + 1); else damage += e.amount; }
        game = step.game; rounds++;
      }
      const won = game.run?.result !== 'lost';
      if (boss) {
        t.bossIn++; t.bossRounds += rounds; t.bossHp += hpShareOf(start.party); t.bossMp += mpShareOf(start.party);
        if (won) { t.bossWon++; t.won++; }
      } else {
        t.waves++; t.mpIn += mpShareOf(start.party); t.rounds += rounds; t.damage += damage / start.party.reduce((s, p) => s + p.maxHp, 0);
        if (won) for (const n of foes.values()) { t.foes++; t.hits += n; if (n === 1) t.oneHit++; }
      }
    }
  }
  console.log(`\n${classIds.join(', ')}: ${runs} runs, ${pct(tally.at(-1)!.won, runs)} clear every wave`);
  console.table(worlds.map((w, i) => {
    const t = tally[i]!;
    return { world: w.name, cleared: pct(t.won, t.entered), 'fell to one hit': pct(t.oneHit, t.foes), 'hits each': avg(t.hits, t.foes), 'rounds a wave': avg(t.rounds, t.waves), 'HP lost a wave': pct(t.damage, t.waves), 'MP going in': pct(t.mpIn, t.waves), 'HP at boss': pct(t.bossHp, t.bossIn), 'MP at boss': pct(t.bossMp, t.bossIn), 'boss rounds': avg(t.bossRounds, t.bossIn), 'boss won': pct(t.bossWon, t.bossIn) };
  }));
}
