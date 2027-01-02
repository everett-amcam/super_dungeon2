/** One run through the real run layer by a party that wears the gear it is offered and keeps Empower up. */
import { act, newGame, startRun, type Game, type RunAction, type RunEvent } from '../engine/run';
import { choicesFor } from '../engine/battle';
import { itemOf, slotShare } from '../engine/items';
import type { Content } from '../engine/content';
import type { BattleState, PartyMember } from '../engine/types';
import { steadyCamp } from './camp';
import { steadyPolicy, type Policy } from './policy';

/** The steady player, except that a caster of Empower with nothing urgent to do casts it on the first of the two strongest attackers who lacks it. */
export const empowering: Policy = (c, state) => {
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

/** How a character rates gear: what one point of STR and of INT is worth to them, and how badly they want it against the others. */
export interface Taste { str: number; int: number; pull?: number }
export type Tastes = (member: PartyMember) => Taste;
export const plainTaste: Tastes = (m) => (m.int > m.str ? { str: 0, int: 2 } : { str: 2, int: 0 });

/** Wears an offered item on whoever gains most from it, counting only the attack stat, DEF, MND and HP they use. Otherwise throws it away. */
function pickGear(c: Content, game: Game, options: string[], tastes: Tastes): Game {
  const run = game.run!;
  const worth = (id: string | null, t: Taste): number => {
    if (id === null) return 0;
    const item = itemOf(c, id), b = item.bonuses;
    // An effect is worth about a quarter of its item's points, and each goes up with the wave like they do.
    const effects = (item.passives ?? []).length * 0.25 * c.itemBudget.perWave * ((item.band[0] + item.band[1]) / 2) * slotShare(c, item);
    return ((b.str ?? 0) * t.str + (b.int ?? 0) * t.int + (b.def ?? 0) + (b.mnd ?? 0) + (b.maxHp ?? 0) / c.itemBudget.hpPerPoint + effects) * (t.pull ?? 1);
  };
  const ideas = options.flatMap((option) => run.party.map((m) => {
    const slot = itemOf(c, option).slot, taste = tastes(m);
    return { option, id: m.id, gain: worth(option, taste) - worth(run.equipment[m.id]![slot], taste) };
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

export interface GearedWave { start: BattleState; events: RunEvent[]; rounds: number; won: boolean }

/** Plays until the party falls or wave 90 is cleared, and returns the game as it stands then. */
export function playGeared(content: Content, classIds: readonly string[], seed: string, observe: (wave: GearedWave) => void, tastes: Tastes = plainTaste): Game {
  const per = content.waves.wavesPerWorld;
  let game = startRun(content, newGame(), { classIds, seed }).game;
  while (game.run && game.run.phase !== 'over' && game.run.phase !== 'victory') {
    const run = game.run, offer = run.offers[0];
    if (run.phase === 'reward' && offer?.kind === 'gear') { game = pickGear(content, game, offer.options, tastes); continue; }
    const camp = (offered: readonly string[]) => steadyCamp(content, run.party, { offered, tents: run.tents, bossNext: run.wave % per === per - 1 });
    if (run.phase === 'reward') { game = act(content, game, { type: 'take-reward', option: camp(offer!.options).consumable! }).game; continue; }
    if (run.phase === 'camp' && !run.tentPitched && camp([]).tent) { game = act(content, game, { type: 'pitch-tent' }).game; continue; }
    game = act(content, game, { type: 'next-wave' }).game;
    const start = game.run!.battle!, events: RunEvent[] = [];
    let rounds = 0;
    while (game.run?.battle) {
      const step = act(content, game, { type: 'round', commands: empowering(content, game.run.battle) });
      events.push(...step.events);
      game = step.game; rounds++;
    }
    observe({ start, events, rounds, won: game.run?.result !== 'lost' });
  }
  return game;
}
