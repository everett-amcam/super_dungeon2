/**
 * The run layer: everything between battles. Like a battle, a game is plain JSON, and `act`
 * returns a new game and a list of events without changing the one it was given.
 *
 * A wave goes: battle, level-up, recovery of a fallen party's gear if it lies here, the reward
 * offers one at a time, then a camp, or the Tavern after a boss.
 */
import type { Rarity } from '../data/schema';
import { resolveRound, startBattle } from './battle';
import { find, type Content } from './content';
import { greenId, itemOf } from './items';
import { emptyEquipment, gearBonuses, kitOf, isStarter, shed, startersFor, wear, wornItems, type Equipment, type Slot } from './gear';
import { CHARACTERS, changeClass, createParty, levelUpParty, recoverParty, refit, restoreParty } from './party';
import { Rng, type RngState } from './rng';
import { worldOfWave } from './stats';
import type { BattleEvent, BattleState, Command, PartyMember } from './types';

export type Phase = 'start' | 'battle' | 'recovery' | 'reward' | 'camp' | 'tavern' | 'victory' | 'over';
export type RunResult = 'won' | 'lost' | 'abandoned';
/** Ids of consumables or of items. The player takes one. */
export interface Offer { kind: 'consumable' | 'gear'; options: string[] }
/** What a wiped party was wearing, lying at the wave where it fell. */
export interface Fallen { wave: number; items: string[] }

export interface RunState {
  seed: string;
  phase: Phase;
  /** The wave being fought, or the one just cleared. In `start` it is 0. */
  wave: number;
  /** The party outside battle. During a battle this is how it walked in, and `battle.party` is current. */
  party: PartyMember[];
  /** By character id. Stats in `party` already include what the gear adds. */
  equipment: Record<string, Equipment>;
  tents: number;
  /** A Tent is up at this camp, so the stash is open. */
  tentPitched: boolean;
  battle: BattleState | null;
  /** Where the battle rolls continue from at the next wave. */
  battleRng: RngState;
  /** Offers have their own rolls, so what is offered never depends on how a fight went. */
  lootRng: RngState;
  /** Offers still to be answered for the wave just cleared. The first is the current one. */
  offers: Offer[];
  /** How many orange items this run has offered. Left out while it is none. */
  orangeOffered?: number;
  result: RunResult | null;
}

/** Everything that is saved. The stash and the fallen party's drop outlive a run. */
export interface Game {
  /** Item ids. The same item can be held more than once. */
  stash: string[];
  fallen: Fallen | null;
  run: RunState | null;
}

/** `discard` names items to throw away so that the stash does not overflow. It may name an item that is only just arriving. */
export type RunAction =
  | { type: 'next-wave' }
  | { type: 'round'; commands: Command[] }
  | { type: 'recover'; discard?: string[] }
  | { type: 'take-reward'; option: string; equip?: { character: string; slot?: Slot }; discard?: string[] }
  | { type: 'pitch-tent' }
  | { type: 'equip'; character: string; item: string; slot?: Slot; discard?: string[] }
  | { type: 'unequip'; character: string; slot: Slot; discard?: string[] }
  | { type: 'discard'; item: string }
  | { type: 'change-class'; character: string; classId: string; discard?: string[] }
  | { type: 'finish' }
  | { type: 'abandon' };

export type RunEvent =
  | BattleEvent
  | { type: 'run-start'; seed: string; classes: string[] }
  | { type: 'wave-start'; wave: number }
  | { type: 'wave-cleared'; wave: number }
  | { type: 'offer'; offer: Offer }
  | { type: 'reward'; kind: Offer['kind']; option: string }
  | { type: 'fallen-found'; wave: number; items: string[] }
  | { type: 'fallen-dropped'; wave: number; items: string[]; lost: string[] }
  | { type: 'stash'; added: string[]; discarded: string[] }
  | { type: 'equipment'; character: string; equipment: Equipment }
  | { type: 'class-change'; character: string; classId: string }
  | { type: 'rest'; at: 'tent' | 'tavern'; tents: number }
  | { type: 'gear-lost'; items: string[] }
  | { type: 'run-end'; result: RunResult; wave: number };

export interface Step { game: Game; events: RunEvent[] }
interface Ctx { content: Content; game: Game; run: RunState; events: RunEvent[] }

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

// --- Reading a game ---

export const newGame = (): Game => ({ stash: [], fallen: null, run: null });
export const lastWave = (content: Content): number => content.waves.wavesPerWorld * content.waves.worlds.length;
export const runActive = (game: Game): boolean => game.run !== null && game.run.phase !== 'over';
/** Gear may be moved between characters and the stash. */
export const stashOpen = (run: RunState): boolean => run.phase === 'start' || run.phase === 'tavern' || run.phase === 'victory' || (run.phase === 'camp' && run.tentPitched);
export const classChangeOpen = (run: RunState): boolean => run.phase === 'start' || run.phase === 'tavern';
/** The party as it stands now, in or out of battle. */
export const partyNow = (run: RunState): PartyMember[] => run.battle?.party ?? run.party;
/** The wave the party is fighting or would fight next: where its gear falls if the run ends now. */
export const frontWave = (content: Content, run: RunState): number => (run.phase === 'battle' ? run.wave : Math.min(lastWave(content), run.wave + 1));

/** Whether this game should be written to storage now. See `autosave` in run.json. */
export function isCheckpoint(content: Content, game: Game): boolean {
  if (content.run.autosave === 'every-action' || game.run === null) return true;
  return game.run.phase === 'over' || (game.run.phase === 'battle' && game.run.battle?.round === 0);
}

// --- Offers ---

/** The items in the data file a gear offer at this wave draws from: those whose band includes it. Green items are made from the white ones. */
export const itemsInBand = (content: Content, wave: number, rarity?: Rarity): string[] =>
  content.items.filter((i) => !i.starter && i.band[0] <= wave && wave <= i.band[1] && (rarity === undefined || i.rarity === rarity)).map((i) => i.id);

/** What to draw when nothing of a tier is left to offer. */
const BELOW: Record<Rarity, Rarity> = { orange: 'purple', purple: 'blue', blue: 'green', green: 'white', white: 'white' };

/** A few different items. The tier of each is rolled first, then the item, and for a green one its aspect. */
function drawGear(content: Content, rng: Rng, weights: Record<Rarity, number>, at: number, oranges: number): string[] {
  const bases = new Set<string>(), out: string[] = [];
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  while (out.length < content.waves.rewards.offers) {
    let roll = rng.float() * total;
    let rarity = (Object.keys(weights) as Rarity[]).find((r) => (roll -= weights[r]) < 0) ?? 'white';
    if (rarity === 'orange' && oranges <= 0) rarity = BELOW.orange;
    const poolOf = (r: Rarity): string[] => itemsInBand(content, at, r === 'green' ? 'white' : r).filter((id) => !bases.has(id));
    while (poolOf(rarity).length === 0 && rarity !== 'white') rarity = BELOW[rarity];
    const pool = poolOf(rarity);
    if (pool.length === 0) throw new Error(`Not enough items for an offer at wave ${at}`);
    const base = rng.pick(pool);
    bases.add(base);
    if (rarity === 'orange') oranges--;
    out.push(rarity === 'green' ? greenId(base, rng.pick(content.aspects).id, at) : base);
  }
  return out;
}

const orangesIn = (content: Content, ids: readonly string[]): number => ids.filter((id) => itemOf(content, id).rarity === 'orange').length;

/** What clearing a wave offers: the consumables that come up this time, gear on a gear wave, and several gear offers from further ahead after a boss. `orangeOffered` is how many orange items the run has offered. */
export function offersFor(content: Content, wave: number, rng: Rng, orangeOffered = 0): Offer[] {
  const { wavesPerWorld, rewards } = content.waves, inWorld = wave % wavesPerWorld;
  const { itemDrops } = content, rows = inWorld === 0 ? itemDrops.boss : itemDrops.normal, weights = rows[worldOfWave(wave, wavesPerWorld)]!;
  let left = itemDrops.orangePerRun - orangeOffered;
  const gear = (at: number): Offer => {
    const options = drawGear(content, rng, weights, at, left);
    left -= orangesIn(content, options);
    return { kind: 'gear', options };
  };
  if (inWorld === 0) return Array.from({ length: rewards.bossGearPicks }, () => gear(wave + rewards.bossLookaheadWaves));
  if (rewards.gearWaves.includes(inWorld)) return [gear(wave)];
  return [{ kind: 'consumable', options: content.run.consumables.filter((c) => c.offerChance === undefined || rng.chance(c.offerChance)).map((c) => c.id) }];
}

// --- Starting ---

export function startRun(content: Content, before: Game, options: { classIds: readonly string[]; seed: string | number }): Step {
  if (runActive(before)) throw new Error('A run is in progress. Abandon it first');
  const game = copy(before), seed = String(options.seed);
  game.run = {
    seed, phase: 'start', wave: 0,
    party: createParty(content, options.classIds),
    equipment: Object.fromEntries(CHARACTERS.map((id) => [id, emptyEquipment()])),
    tents: Math.min(content.run.tent.max, content.run.tent.startWith), tentPitched: false,
    battle: null, battleRng: Rng.fromSeed(seed).state(), lootRng: Rng.fromSeed(`${seed}:loot`).state(),
    offers: [], result: null,
  };
  return { game, events: [{ type: 'run-start', seed, classes: [...options.classIds] }] };
}

/** The wave whose size the party's HP is kept at: the one being fought, or from the level-up on, the next. */
export const sizeWave = (run: RunState): number => (run.phase === 'battle' ? run.wave : run.wave + 1);

// --- Pieces of a step ---

function need(run: RunState, ok: boolean, what: string): void {
  if (!ok) throw new Error(`Cannot ${what} now (${run.phase})`);
}

function gearOf(run: RunState, character: string): Equipment {
  const equipment = run.equipment[character];
  if (!equipment) throw new Error(`No character "${character}"`);
  return equipment;
}

/** Recomputes one character's stats from what they now wear. Outside a full rest this never heals. */
function refitMember({ content, run, events }: Ctx, character: string): void {
  const equipment = gearOf(run, character);
  // At the start and in the Tavern the party is fully rested, so it stays full whatever it puts on.
  const rested = classChangeOpen(run);
  run.party = run.party.map((m) => {
    if (m.id !== character) return m;
    const fitted = refit(content, m, gearBonuses(content, equipment, m.classId), sizeWave(run), kitOf(content, equipment, m.classId));
    return rested ? { ...fitted, hp: fitted.maxHp, mp: fitted.maxMp } : fitted;
  });
  events.push({ type: 'equipment', character, equipment: { ...equipment } });
}

/** Fills empty main hand and armor slots with the class's starter items. Called before a wave that starts from a full rest. */
function outfit(ctx: Ctx): void {
  for (const m of ctx.run.party) {
    const equipment = gearOf(ctx.run, m.id), starters = startersFor(ctx.content, equipment, m.classId);
    for (const { slot, item } of starters) wear(ctx.content, equipment, m.classId, item, slot);
    if (starters.length) refitMember(ctx, m.id);
  }
}

/** Adds items to the stash and throws away the named ones. Starter items vanish instead. Fails if it still does not fit. */
function settle({ content, game, events }: Ctx, arriving: readonly string[], discard: readonly string[] = []): void {
  const incoming = arriving.filter((id) => !isStarter(content, id));
  const pool = [...game.stash, ...incoming];
  for (const id of discard) {
    const at = pool.lastIndexOf(id);
    if (at < 0) throw new Error(`Cannot discard ${id}: it is not in the stash`);
    pool.splice(at, 1);
  }
  const over = pool.length - content.run.stash.slots;
  if (over > 0) throw new Error(`The stash holds ${content.run.stash.slots}. Choose ${over} more to discard`);
  game.stash = pool;
  if (incoming.length || discard.length) events.push({ type: 'stash', added: [...incoming], discarded: [...discard] });
}

/** Undresses the party and returns what is worth keeping track of: everything but starter items. */
function stripGear(ctx: Ctx): string[] {
  const items = CHARACTERS.flatMap((id) => wornItems(gearOf(ctx.run, id)));
  for (const id of CHARACTERS) { ctx.run.equipment[id] = emptyEquipment(); if (items.length) refitMember(ctx, id); }
  return items.filter((id) => !isStarter(ctx.content, id));
}

/** Everything worn falls at this wave. Whatever an earlier party left is gone for good. */
function dropGear(ctx: Ctx, wave: number): void {
  const items = stripGear(ctx), lost = ctx.game.fallen?.items ?? [];
  ctx.game.fallen = items.length ? { wave, items } : null;
  ctx.events.push({ type: 'fallen-dropped', wave, items, lost });
}

function endRun({ run, events }: Ctx, result: RunResult): void {
  Object.assign(run, { phase: 'over', battle: null, offers: [], tentPitched: false, result });
  events.push({ type: 'run-end', result, wave: run.wave });
}

/** A won run ends here. Anything still worn does not come back. */
function finish(ctx: Ctx): void {
  const items = stripGear(ctx);
  if (items.length) ctx.events.push({ type: 'gear-lost', items });
  endRun(ctx, 'won');
}

function afterRewards(ctx: Ctx): void {
  const { content, run, events } = ctx, { tent } = content.run;
  if (run.wave === lastWave(content)) {
    if (content.run.endOfRun.victoryCamp) run.phase = 'victory'; else finish(ctx);
  } else if (run.wave % content.waves.wavesPerWorld === 0) {
    run.phase = 'tavern';
    run.party = restoreParty(run.party);
    run.tents = Math.min(tent.max, run.tents + tent.perTavern);
    events.push({ type: 'rest', at: 'tavern', tents: run.tents });
  } else {
    run.phase = 'camp';
  }
}

function showOffer(ctx: Ctx): void {
  const offer = ctx.run.offers[0];
  if (!offer) return afterRewards(ctx);
  ctx.run.phase = 'reward';
  ctx.events.push({ type: 'offer', offer });
}

function waveWon(ctx: Ctx): void {
  const { content, game, run, events } = ctx;
  const levelled = levelUpParty(content, run.party, run.wave + 1, (id) => gearBonuses(content, gearOf(run, id), find(run.party, id).classId));
  run.party = levelled.party;
  events.push(...levelled.events, { type: 'wave-cleared', wave: run.wave });
  const rng = Rng.fromState(run.lootRng);
  run.offers = offersFor(content, run.wave, rng, run.orangeOffered);
  const oranges = run.offers.reduce((n, o) => n + (o.kind === 'gear' ? orangesIn(content, o.options) : 0), 0);
  if (oranges > 0) run.orangeOffered = (run.orangeOffered ?? 0) + oranges;
  run.lootRng = rng.state();
  if (game.fallen?.wave === run.wave) {
    run.phase = 'recovery';
    events.push({ type: 'fallen-found', wave: run.wave, items: [...game.fallen.items] });
  } else showOffer(ctx);
}

// --- Acting ---

/** Applies one action. Throws, and changes nothing, if the action is not allowed now. */
export function act(content: Content, before: Game, action: RunAction): Step {
  const game = copy(before), run = game.run;
  if (!run || run.phase === 'over') throw new Error('There is no run in progress');
  const events: RunEvent[] = [], ctx: Ctx = { content, game, run, events };

  switch (action.type) {
    case 'next-wave': {
      need(run, run.phase === 'start' || run.phase === 'camp' || run.phase === 'tavern', 'start a wave');
      if (classChangeOpen(run)) outfit(ctx);
      run.wave += 1;
      run.phase = 'battle';
      run.tentPitched = false;
      run.battle = startBattle(content, run.party, run.wave, run.battleRng);
      events.push({ type: 'wave-start', wave: run.wave });
      break;
    }
    case 'round': {
      need(run, run.battle !== null, 'fight');
      const result = resolveRound(content, run.battle as BattleState, action.commands);
      events.push(...result.events);
      run.battle = result.state;
      if (result.state.outcome === 'ongoing') break;
      run.battle = null;
      run.battleRng = result.state.rng;
      run.party = result.state.party;
      if (result.state.outcome === 'won') waveWon(ctx);
      else { dropGear(ctx, run.wave); endRun(ctx, 'lost'); }
      break;
    }
    case 'recover': {
      need(run, run.phase === 'recovery', 'recover gear');
      settle(ctx, game.fallen?.items ?? [], action.discard);
      game.fallen = null;
      showOffer(ctx);
      break;
    }
    case 'take-reward': {
      const offer = run.offers[0];
      need(run, run.phase === 'reward' && offer !== undefined, 'take a reward');
      if (!offer?.options.includes(action.option)) throw new Error(`${action.option} is not on offer`);
      if (offer.kind === 'consumable') {
        if (action.equip || action.discard?.length) throw new Error('A consumable is used at once. It cannot be equipped or discarded');
        run.party = recoverParty(run.party, find(content.run.consumables, action.option).restores);
      } else if (action.equip) {
        const { character } = action.equip, member = find(run.party, character);
        const off = wear(content, gearOf(run, character), member.classId, action.option, action.equip.slot ?? itemOf(content, action.option).slot);
        refitMember(ctx, character);
        settle(ctx, off, action.discard);
      } else settle(ctx, [action.option], action.discard);
      events.push({ type: 'reward', kind: offer.kind, option: action.option });
      run.offers.shift();
      showOffer(ctx);
      break;
    }
    case 'pitch-tent': {
      need(run, run.phase === 'camp' && !run.tentPitched, 'pitch a Tent');
      if (run.tents < 1) throw new Error('The party has no Tent');
      run.tents -= 1;
      run.tentPitched = true;
      run.party = recoverParty(run.party, content.run.tent.restores);
      events.push({ type: 'rest', at: 'tent', tents: run.tents });
      break;
    }
    case 'equip': {
      need(run, stashOpen(run), 'change gear');
      const at = game.stash.indexOf(action.item);
      if (at < 0) throw new Error(`${action.item} is not in the stash`);
      game.stash.splice(at, 1);
      const off = wear(content, gearOf(run, action.character), find(run.party, action.character).classId, action.item, action.slot ?? itemOf(content, action.item).slot);
      refitMember(ctx, action.character);
      settle(ctx, off, action.discard);
      break;
    }
    case 'unequip': {
      need(run, stashOpen(run), 'change gear');
      const equipment = gearOf(run, action.character), id = equipment[action.slot];
      if (id === null) throw new Error(`${action.character} has nothing in ${action.slot}`);
      equipment[action.slot] = null;
      refitMember(ctx, action.character);
      settle(ctx, [id], action.discard);
      break;
    }
    case 'discard': {
      need(run, stashOpen(run), 'open the stash');
      settle(ctx, [], [action.item]);
      break;
    }
    case 'change-class': {
      need(run, classChangeOpen(run), 'change class');
      find(content.classes, action.classId);
      const equipment = gearOf(run, action.character), off = shed(content, equipment, action.classId);
      run.party = run.party.map((m) => (m.id === action.character ? changeClass(content, m, action.classId, gearBonuses(content, equipment, action.classId), sizeWave(run), kitOf(content, equipment, action.classId)) : m));
      events.push({ type: 'class-change', character: action.character, classId: action.classId });
      if (off.length) events.push({ type: 'equipment', character: action.character, equipment: { ...equipment } });
      settle(ctx, off, action.discard);
      break;
    }
    case 'finish': {
      need(run, run.phase === 'victory', 'finish the run');
      finish(ctx);
      break;
    }
    case 'abandon': {
      if (run.phase === 'victory') { finish(ctx); break; }
      dropGear(ctx, frontWave(content, run));
      endRun(ctx, 'abandoned');
      break;
    }
  }
  return { game, events };
}
