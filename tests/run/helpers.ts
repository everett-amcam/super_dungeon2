import { content as real } from '../../data/index';
import type { Content } from '../../engine/content';
import { find } from '../../engine/content';
import { act, newGame, startRun, type Game, type RunAction, type RunEvent, type RunState } from '../../engine/run';
import { steadyCamp } from '../../sim/camp';
import { steadyPolicy, type Policy } from '../../sim/policy';

export const variant = (change: (c: Content) => void): Content => { const c = structuredClone(real); change(c); return c; };
const flat = (value: number) => ({ base: value, perWave: 0, perWorld: 0 });
/** Every enemy falls to one hit and barely scratches, so tests of the run layer do not depend on balance. */
export const easy = variant((c) => { for (const a of c.archetypes) Object.assign(a.curves, { hp: flat(1), str: flat(1), int: flat(1) }); });
/** Every enemy is unbeatable. Start a wave with this to make the party wipe there. */
export const doom = variant((c) => { for (const a of c.archetypes) Object.assign(a.curves, { hp: flat(10_000_000), str: flat(1_000_000) }); });

export const PARTY = ['barbarian', 'paladin', 'sorceress', 'ninja'];
export const runOf = (game: Game): RunState => { if (!game.run) throw new Error('no run'); return game.run; };
export const hero = (game: Game, id: string) => find(runOf(game).party, id);

/** A game with a run at its start screen and these items in the stash. */
export function begin(stash: string[] = [], classIds = PARTY, seed: string | number = 'run-test', from: Game = newGame()): Game {
  return startRun(real, { ...from, stash: [...from.stash, ...stash] }, { classIds, seed }).game;
}

/** Applies actions in order and returns the last game with every event. */
export function steps(content: Content, game: Game, ...actions: RunAction[]): { game: Game; events: RunEvent[] } {
  const events: RunEvent[] = [];
  for (const action of actions) { const step = act(content, game, action); game = step.game; events.push(...step.events); }
  return { game, events };
}

/** Fights the battle in progress to its end. */
export function fight(content: Content, game: Game, policy: Policy = steadyPolicy): { game: Game; events: RunEvent[] } {
  const events: RunEvent[] = [];
  while (game.run?.battle) { const step = act(content, game, { type: 'round', commands: policy(content, game.run.battle) }); game = step.game; events.push(...step.events); }
  return { game, events };
}

export interface Player {
  policy?: Policy;
  /** Answers a gear offer. Without it the first item goes to the stash, or is thrown away if the stash is full. */
  gear?: (content: Content, game: Game, options: string[]) => RunAction;
}

/** What to do outside battle, as the scripted player of the simulator would: its consumable, its Tent, and on to the next wave. */
export function between(content: Content, game: Game, player: Player = {}): RunAction {
  const run = runOf(game), { wavesPerWorld } = content.waves;
  const camp = (offered: readonly string[]) => steadyCamp(content, run.party, { offered, tents: run.tents, bossNext: run.wave % wavesPerWorld === wavesPerWorld - 1 });
  switch (run.phase) {
    case 'recovery': return { type: 'recover', discard: [...game.stash, ...(game.fallen?.items ?? [])].slice(content.run.stash.slots) };
    case 'reward': {
      const offer = run.offers[0]!;
      if (offer.kind === 'consumable') return { type: 'take-reward', option: camp(offer.options).consumable! };
      if (player.gear) return player.gear(content, game, offer.options);
      const option = offer.options[0]!;
      return { type: 'take-reward', option, ...(game.stash.length >= content.run.stash.slots && { discard: [option] }) };
    }
    case 'camp': return !run.tentPitched && camp([]).tent ? { type: 'pitch-tent' } : { type: 'next-wave' };
    case 'victory': return { type: 'finish' };
    default: return { type: 'next-wave' };
  }
}

/** Plays on until `stop` says so or the run is over. `stop` is asked before every action outside battle. */
export function play(content: Content, game: Game, stop: (run: RunState) => boolean = () => false, player: Player = {}): { game: Game; events: RunEvent[] } {
  const events: RunEvent[] = [];
  while (game.run && game.run.phase !== 'over') {
    if (game.run.battle) { const fought = fight(content, game, player.policy); game = fought.game; events.push(...fought.events); continue; }
    if (stop(game.run)) break;
    const step = act(content, game, between(content, game, player));
    game = step.game; events.push(...step.events);
  }
  return { game, events };
}

/** Plays until this wave has been cleared and its rewards taken: the camp or Tavern after it. */
export const clearTo = (content: Content, game: Game, wave: number, player: Player = {}) =>
  play(content, game, (run) => run.wave === wave && (run.phase === 'camp' || run.phase === 'tavern' || run.phase === 'victory'), player);

/** Walks to `wave` and wipes there. */
export function wipeAt(game: Game, wave: number, content: Content = easy): { game: Game; events: RunEvent[] } {
  const at = wave > 1 ? clearTo(content, game, wave - 1).game : game;
  return fight(doom, act(doom, at, { type: 'next-wave' }).game);
}

export const ofType = <T extends RunEvent['type']>(events: readonly RunEvent[], type: T) => events.filter((e): e is Extract<RunEvent, { type: T }> => e.type === type);
