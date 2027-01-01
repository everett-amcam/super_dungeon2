import type { Content } from '../engine/content';
import { resolveRound, startBattle } from '../engine/battle';
import { spawnsForWave, type Spawn } from '../engine/enemies';
import { find } from '../engine/content';
import { emptyEquipment, gearBonuses, kitOf, startersFor, type Bonuses } from '../engine/gear';
import { createParty, levelUpParty, recoverParty, refit, restoreParty } from '../engine/party';
import { Rng } from '../engine/rng';
import { offersFor } from '../engine/run';
import type { BattleEvent, BattleState, Command, PartyMember } from '../engine/types';
import { hpShareOf, mpShareOf, steadyCamp, type CampPolicy } from './camp';
import type { Policy } from './policy';

export interface RunOptions {
  classIds: readonly string[];
  seed: string | number;
  policy: Policy;
  /**
   * What happens to the party between ordinary waves. The Tavern after each boss always restores.
   * "run-rules" follows data/run.json and the reward table: a consumable after each wave that offers
   * one, chosen from what that wave offers, and a Tent when the camp policy pitches it. The party wears only its starter items, so it is a floor.
   * "full-restore" and "nothing" are the two extremes, kept for comparison.
   */
  between: 'nothing' | 'full-restore' | 'run-rules';
  camp?: CampPolicy;
  /** Called after every wave with the state it began from, what happened, and the state it ended in. */
  observe?: (start: BattleState, events: readonly BattleEvent[], end: BattleState) => void;
  spawns?: (wave: number) => Spawn[];
  /** A battle longer than this counts as a loss, so a stalemate cannot hang a run. */
  maxRounds?: number;
}
export interface WaveLog {
  wave: number; rounds: number; outcome: 'won' | 'lost'; knockedOut: number;
  /** Damage taken in the wave over the party's total maximum HP. */
  damageShare: number;
  /** Average HP and MP share the party walked in with. */
  hpStart: number; mpStart: number;
  /** What was used before this wave. */
  consumable?: string; tent?: boolean;
}
export interface RunResult {
  waves: WaveLog[];
  cleared: number;
  party: PartyMember[];
  events: BattleEvent[];
  /** Every command given, by round, so a run can be replayed without its policy. */
  commands: Command[][];
  finalState: BattleState;
}

/** A new party in its starter items, and what those add, for the level-ups. It wears nothing else in the simulator. */
export function startingParty(content: Content, classIds: readonly string[]): { party: PartyMember[]; bonusesOf: (id: string) => Bonuses } {
  const bonuses: Record<string, Bonuses> = {};
  const party = createParty(content, classIds).map((m) => {
    const equipment = emptyEquipment();
    for (const { slot, item } of startersFor(content, equipment, m.classId)) equipment[slot] = item;
    const fitted = refit(content, m, bonuses[m.id] = gearBonuses(content, equipment, m.classId), 1, kitOf(content, equipment, m.classId));
    return { ...fitted, hp: fitted.maxHp, mp: fitted.maxMp };
  });
  return { party, bonusesOf: (id) => bonuses[id]! };
}

/** Plays a run from wave 1 until a wipe or the last wave. */
export function playRun(content: Content, options: RunOptions): RunResult {
  const { wavesPerWorld, worlds } = content.waves;
  const last = wavesPerWorld * worlds.length;
  const events: BattleEvent[] = [], commands: Command[][] = [], waves: WaveLog[] = [];
  const { party: fresh, bonusesOf } = startingParty(content, options.classIds);
  let party = fresh;
  let rng = Rng.fromSeed(options.seed).state();
  const { run } = content;
  // Offers roll apart from the battle, exactly as in engine/run.ts, so the two stay in step.
  const lootRng = Rng.fromSeed(`${options.seed}:loot`);
  let tents = run.tent.startWith, used: Pick<WaveLog, 'consumable' | 'tent'> = {};
  for (let wave = 1; ; wave++) {
    let state = startBattle(content, party, wave, rng, options.spawns?.(wave) ?? spawnsForWave(content, wave));
    const maxHp = state.party.reduce((sum, p) => sum + p.maxHp, 0), from = events.length, start = state;
    while (state.outcome === 'ongoing' && state.round < (options.maxRounds ?? 200)) {
      const chosen = options.policy(content, state);
      const result = resolveRound(content, state, chosen);
      commands.push(chosen);
      events.push(...result.events);
      state = result.state;
    }
    const ids = new Set(state.party.map((p) => p.id));
    let damage = 0, knockedOut = 0;
    for (const e of events.slice(from)) {
      if (e.type === 'damage' && ids.has(e.target)) damage += e.amount;
      if (e.type === 'ko' && ids.has(e.target)) knockedOut++;
    }
    const outcome = state.outcome === 'won' ? 'won' : 'lost';
    waves.push({ wave, rounds: state.round, outcome, knockedOut, damageShare: damage / maxHp, hpStart: hpShareOf(start.party), mpStart: mpShareOf(start.party), ...used });
    options.observe?.(start, events.slice(from), state);
    rng = state.rng;
    if (outcome === 'won') {
      const levelled = levelUpParty(content, state.party, wave + 1, bonusesOf);
      events.push(...levelled.events);
      party = levelled.party;
    }
    if (outcome === 'lost' || wave === last) return { waves, cleared: outcome === 'won' ? wave : wave - 1, party: state.party, events, commands, finalState: state };
    const inWorld = wave % wavesPerWorld;
    const offered = offersFor(content, wave, lootRng).flatMap((o) => (o.kind === 'consumable' ? o.options : []));
    used = {};
    if (inWorld === 0 || options.between === 'full-restore') {
      // Between ordinary waves the gauge and Auras stay. The Tavern clears them.
      const rested = restoreParty(party);
      party = inWorld === 0 ? rested : rested.map((p, i) => ({ ...p, gauge: party[i]?.gauge ?? 0, aura: party[i]?.aura ?? null }));
      if (inWorld === 0) tents = Math.min(run.tent.max, tents + run.tent.perTavern);
    } else if (options.between === 'run-rules') {
      const choice = (options.camp ?? steadyCamp)(content, party, { offered, tents, bossNext: inWorld === wavesPerWorld - 1 });
      if (choice.consumable !== undefined) { party = recoverParty(party, find(run.consumables, choice.consumable).restores); used.consumable = choice.consumable; }
      if (choice.tent && tents > 0) { party = recoverParty(party, run.tent.restores); tents--; used.tent = true; }
    }
  }
}
