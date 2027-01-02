/**
 * The save file: one JSON document holding the stash, the fallen party's drop and the run.
 * Browser storage and the export file hold the same text. Reading checks everything, because
 * an export file can come from anywhere.
 */
import { z } from 'zod';
import { passive } from '../data/schema';
import type { Content } from '../engine/content';
import { fitsSlot, gearBonuses, kitOf, proficiencyOf, SLOTS, wornItems } from '../engine/gear';
import { findItem } from '../engine/items';
import { refit } from '../engine/party';
import { numberScale } from '../engine/stats';
import { sizeWave, type Game } from '../engine/run';
import type { PartyMember } from '../engine/types';

export const SAVE_FORMAT = 'superdungeon-save';
/** Version 1 is from before the item tiers of January 2027. Reading one swaps its retired items and works the party's stats out again. */
export const SAVE_VERSION = 2;

const count = z.number().int().nonnegative();
const turns = z.number().int();
const share = z.number().min(0).max(1);
const stat = z.enum(['str', 'def', 'int', 'mnd']);
const rng = z.tuple([count, count, count, count]).refine((s) => s.every((n) => n <= 0xffffffff), 'not a generator state');

const status = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('empower'), turns, rank: z.number().int() }),
  z.strictObject({ type: z.literal('fury'), turns }),
  z.strictObject({ type: z.literal('lifelink'), turns, share }),
  z.strictObject({ type: z.literal('poison'), turns, maxHpShare: share }),
  z.strictObject({ type: z.literal('slow'), turns }),
  z.strictObject({ type: z.literal('bleed'), turns, amount: count }),
  z.strictObject({ type: z.literal('stat-down'), turns, stat, share }),
]);
const actor = {
  id: z.string(), level: z.number().int().positive(), maxHp: z.number().int().positive(), maxMp: count, hp: count, mp: count,
  str: z.number().int(), def: z.number().int(), int: z.number().int(), mnd: z.number().int(), statuses: z.array(status),
};
const member = z.strictObject({
  ...actor, side: z.literal('party'), classId: z.string(), gauge: z.number().nonnegative(), stance: z.enum(['rage', 'guard']).nullable(),
  aura: z.string().nullable(), challenge: z.string().nullable(), challengeRounds: z.number().int().optional(),
  form: z.strictObject({ id: z.string(), actionsLeft: z.number().int() }).nullable(),
  kit: z.strictObject({ skills: z.array(z.string()), weaponStr: z.number().int(), passives: z.array(passive).optional() }).optional(),
  survived: z.literal(true).optional(),
}).refine((m) => m.hp <= m.maxHp && m.mp <= m.maxMp, 'HP or MP above the maximum');
const enemy = z.strictObject({ ...actor, side: z.literal('enemy'), enemyId: z.string(), elite: z.boolean(), challengeSpent: z.literal(true).optional() });
const battle = z.strictObject({
  wave: z.number().int().positive(), round: count, outcome: z.enum(['ongoing', 'won', 'lost']),
  party: z.array(member), enemies: z.array(enemy), rng,
});
const items = z.array(z.string());
const equipment = z.strictObject({ mainHand: z.string().nullable(), offHand: z.string().nullable(), armor: z.string().nullable(), head: z.string().nullable() });
const run = z.strictObject({
  seed: z.string(),
  phase: z.enum(['start', 'battle', 'recovery', 'reward', 'camp', 'tavern', 'victory', 'over']),
  wave: count, party: z.array(member), equipment: z.record(z.string(), equipment),
  tents: count, tentPitched: z.boolean(), battle: battle.nullable(), battleRng: rng, lootRng: rng,
  offers: z.array(z.strictObject({ kind: z.enum(['consumable', 'gear']), options: items })),
  orangeOffered: z.number().int().positive().optional(),
  result: z.enum(['won', 'lost', 'abandoned']).nullable(),
});
const saveFile = z.strictObject({
  format: z.literal(SAVE_FORMAT), version: z.union([z.literal(1), z.literal(SAVE_VERSION)]),
  /** The numberScale in combat.json when this was written. Saves from before it existed have none, and their HP is unscaled. */
  numberScale: z.strictObject({ base: z.number().positive(), perWave: z.number().nonnegative() }).optional(),
  game: z.strictObject({ stash: items, fallen: z.strictObject({ wave: z.number().int().positive(), items }).nullable(), run: run.nullable() }),
});

export function encodeSave(content: Content, game: Game): string {
  return JSON.stringify({ format: SAVE_FORMAT, version: SAVE_VERSION, numberScale: content.combat.numberScale, game });
}

/** Moves a run's HP from the size it was saved at to the size the game uses now, so a fight in progress goes on with the same shares. */
function resize(content: Content, game: Game, saved: { base: number; perWave: number }): void {
  const now = content.combat.numberScale, { run } = game;
  if (!run || (saved.base === now.base && saved.perWave === now.perWave)) return;
  const grow = (actors: { hp: number; maxHp: number }[], wave: number): void => {
    const by = numberScale(content.combat, wave) / numberScale({ numberScale: saved }, wave);
    for (const a of actors) { a.maxHp = Math.max(1, Math.round(a.maxHp * by)); a.hp = a.hp > 0 ? Math.min(a.maxHp, Math.max(1, Math.round(a.hp * by))) : 0; }
  };
  grow(run.party, sizeWave(run));
  if (run.battle) grow([...run.battle.party, ...run.battle.enemies], run.battle.wave);
}

/** Puts the closest new item in the place of each one that no longer exists. */
function swapRetired(content: Content, game: Game): void {
  const now = (id: string): string => (Object.hasOwn(content.retiredItems, id) ? content.retiredItems[id]! : id);
  game.stash = game.stash.map(now);
  if (game.fallen) game.fallen.items = game.fallen.items.map(now);
  if (!game.run) return;
  for (const worn of Object.values(game.run.equipment)) for (const slot of SLOTS) { const id = worn[slot]; if (id !== null) worn[slot] = now(id); }
  // Two retired items can have the same successor, and an offer shows an item once.
  for (const offer of game.run.offers) if (offer.kind === 'gear') offer.options = [...new Set(offer.options.map(now))];
}

/** Works everyone's stats out again from what they wear. Whoever was at full HP or MP still is. */
function refitAll(content: Content, game: Game): void {
  const { run } = game;
  if (!run) return;
  const again = (party: PartyMember[], wave: number): PartyMember[] => party.map((m) => {
    const worn = run.equipment[m.id]!, next = refit(content, m, gearBonuses(content, worn, m.classId), wave, kitOf(content, worn, m.classId));
    return { ...next, hp: m.hp === m.maxHp ? next.maxHp : next.hp, mp: m.mp === m.maxMp ? next.maxMp : next.mp };
  });
  run.party = again(run.party, sizeWave(run));
  if (run.battle) run.battle.party = again(run.battle.party, run.battle.wave);
}

/** Reads a save. Throws with a plain reason if the text is not a save this game can continue. */
export function decodeSave(content: Content, text: string): Game {
  let json: unknown;
  try { json = JSON.parse(text); } catch { throw new Error('This is not a Superdungeon save: it is not JSON'); }
  const parsed = saveFile.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(`This is not a Superdungeon save this version can read: ${first?.path.join('.') || '(root)'}: ${first?.message}`);
  }
  const game = parsed.data.game as Game;
  if (parsed.data.version === 1) swapRetired(content, game);
  const problem = problemWith(content, game);
  if (problem) throw new Error(`This save does not match the game's data: ${problem}`);
  resize(content, game, parsed.data.numberScale ?? { base: 1, perWave: 0 });
  if (parsed.data.version === 1) refitAll(content, game);
  return game;
}

/** Checks a well-formed save against the game data: that everything it names exists, and that the run hangs together. */
function problemWith(content: Content, game: Game): string | undefined {
  const { run } = game, last = content.waves.wavesPerWorld * content.waves.worlds.length;
  const known = (list: readonly { id: string }[], id: string): boolean => list.some((e) => e.id === id);
  const strange = [...game.stash, ...(game.fallen?.items ?? []), ...(run ? Object.values(run.equipment).flatMap(wornItems) : [])].find((id) => !findItem(content, id));
  if (strange !== undefined) return `unknown item "${strange}"`;
  if (game.stash.length > content.run.stash.slots) return `the stash holds ${game.stash.length} items, and the limit is ${content.run.stash.slots}`;
  if (game.fallen && game.fallen.wave > last) return `gear lies at wave ${game.fallen.wave}, which does not exist`;
  if (!run) return undefined;

  if (run.wave > last || (run.wave === 0) !== (run.phase === 'start')) return `wave ${run.wave} does not fit "${run.phase}"`;
  if ((run.phase === 'battle') !== (run.battle !== null)) return 'the battle and the phase disagree';
  if ((run.phase === 'over') !== (run.result !== null)) return 'the result and the phase disagree';
  if (run.battle && (run.battle.wave !== run.wave || run.battle.outcome !== 'ongoing')) return 'the battle is not the one for this wave';
  if (run.tents > content.run.tent.max) return `${run.tents} Tents, and the limit is ${content.run.tent.max}`;
  for (const party of [run.party, ...(run.battle ? [run.battle.party] : [])]) {
    if (party.length !== Object.keys(run.equipment).length || party.some((m) => !run.equipment[m.id])) return 'the party and its equipment do not match';
    for (const m of party) {
      if (!known(content.classes, m.classId)) return `unknown class "${m.classId}"`;
      if (m.aura !== null && !known(content.actions, m.aura)) return `unknown aura "${m.aura}"`;
      const skill = m.kit?.skills.find((s) => !known(content.skills, s));
      if (skill !== undefined) return `unknown Skill "${skill}"`;
      if (m.form && !known(content.forms, m.form.id)) return `unknown form "${m.form.id}"`;
    }
  }
  for (const e of run.battle?.enemies ?? []) if (!known(content.enemies, e.enemyId)) return `unknown enemy "${e.enemyId}"`;
  for (const m of run.party) {
    const worn = run.equipment[m.id]!, p = proficiencyOf(content, m.classId);
    const main = worn.mainHand === null ? undefined : findItem(content, worn.mainHand);
    for (const slot of SLOTS) {
      const id = worn[slot], item = id === null ? undefined : findItem(content, id);
      if (item && !fitsSlot(item, slot, p)) return `${m.id} cannot wear ${item.name} in ${slot}`;
    }
    if (main?.slot === 'mainHand' && main.twoHanded && worn.offHand !== null) return `${m.id} holds a two-handed weapon and an off-hand item`;
  }
  if (run.offers.length > 0 && run.phase !== 'reward' && run.phase !== 'recovery') return 'offers are waiting outside the reward screen';
  for (const offer of run.offers) for (const id of offer.options) {
    if (offer.kind === 'gear' ? !findItem(content, id) : !known(content.run.consumables, id)) return `unknown ${offer.kind} "${id}" on offer`;
  }
  return undefined;
}
