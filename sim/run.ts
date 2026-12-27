import type { Content } from '../engine/content';
import { resolveRound, startBattle } from '../engine/battle';
import { spawnsForWave, type Spawn } from '../engine/enemies';
import { createParty, levelUpParty, restoreParty } from '../engine/party';
import { Rng } from '../engine/rng';
import type { BattleEvent, BattleState, Command, PartyMember } from '../engine/types';
import type { Policy } from './policy';

export interface RunOptions {
  classIds: readonly string[];
  seed: string | number;
  policy: Policy;
  /**
   * What happens to the party between ordinary waves. The run layer (consumables, gear, Tents) does
   * not exist yet, so "full-restore" stands in for it. "nothing" carries wounds over. The Tavern
   * after each boss always restores.
   */
  between: 'nothing' | 'full-restore';
  spawns?: (wave: number) => Spawn[];
  /** A battle longer than this counts as a loss, so a stalemate cannot hang a run. */
  maxRounds?: number;
}
export interface WaveLog { wave: number; rounds: number; outcome: 'won' | 'lost'; knockedOut: number; damageShare: number }
export interface RunResult {
  waves: WaveLog[];
  cleared: number;
  party: PartyMember[];
  events: BattleEvent[];
  /** Every command given, by round, so a run can be replayed without its policy. */
  commands: Command[][];
  finalState: BattleState;
}

/** Plays a run from wave 1 until a wipe or the last wave. */
export function playRun(content: Content, options: RunOptions): RunResult {
  const { wavesPerWorld, worlds } = content.waves;
  const last = wavesPerWorld * worlds.length;
  const events: BattleEvent[] = [], commands: Command[][] = [], waves: WaveLog[] = [];
  let party = createParty(content, options.classIds);
  let rng = Rng.fromSeed(options.seed).state();
  for (let wave = 1; ; wave++) {
    let state = startBattle(content, party, wave, rng, options.spawns?.(wave) ?? spawnsForWave(content, wave));
    const maxHp = state.party.reduce((sum, p) => sum + p.maxHp, 0), from = events.length;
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
    waves.push({ wave, rounds: state.round, outcome, knockedOut, damageShare: damage / maxHp });
    rng = state.rng;
    if (outcome === 'won') {
      const levelled = levelUpParty(content, state.party);
      events.push(...levelled.events);
      party = levelled.party;
    }
    if (outcome === 'lost' || wave === last) return { waves, cleared: outcome === 'won' ? wave : wave - 1, party: state.party, events, commands, finalState: state };
    if (wave % wavesPerWorld === 0 || options.between === 'full-restore') {
      // Between ordinary waves the gauge and Auras stay. The Tavern clears them.
      const rested = restoreParty(party);
      party = wave % wavesPerWorld === 0 ? rested : rested.map((p, i) => ({ ...p, gauge: party[i]?.gauge ?? 0, aura: party[i]?.aura ?? null }));
    }
  }
}
