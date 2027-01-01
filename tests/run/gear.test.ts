import { describe, expect, it } from 'vitest';
import { content } from '../../data/index';
import { find } from '../../engine/content';
import { fitsSlot, gearBonuses, emptyEquipment, proficiencyOf, slotsFor } from '../../engine/gear';
import { createParty } from '../../engine/party';
import { act, newGame, startRun, stashOpen } from '../../engine/run';
import { decodeSave, encodeSave } from '../../save/format';
import { begin, clearTo, easy, hero, ofType, runOf, steps } from './helpers';

const item = (id: string) => find(content.items, id);

describe('who can wear what', () => {
  it('follows the proficiency table, with a second weapon only for dual wielders', () => {
    const [barbarian, paladin, sorceress, ninja] = ['barbarian', 'paladin', 'sorceress', 'ninja'].map((c) => proficiencyOf(content, c));
    expect(slotsFor(item('watchmans-sword'), barbarian!)).toEqual(['mainHand', 'offHand']);
    expect(slotsFor(item('watchmans-sword'), paladin!)).toEqual(['mainHand']);
    expect(slotsFor(item('watchmans-sword'), sorceress!)).toEqual([]);
    expect(slotsFor(item('goblin-cleaver'), barbarian!)).toEqual(['mainHand']);
    expect(slotsFor(item('goblin-cleaver'), ninja!)).toEqual([]);
    expect(fitsSlot(item('barrel-lid-shield'), 'offHand', paladin!)).toBe(true);
    expect(fitsSlot(item('barrel-lid-shield'), 'offHand', barbarian!)).toBe(false);
    expect(fitsSlot(item('dented-breastplate'), 'head', paladin!)).toBe(false);
  });

  it('counts a weapon in the off hand for its share, rounded down', () => {
    const share = content.proficiency.offHandWeaponStatShare, sword = item('watchmans-sword').bonuses.str!;
    expect(gearBonuses(content, { ...emptyEquipment(), mainHand: 'watchmans-sword', offHand: 'watchmans-sword' }, 'barbarian').str).toBe(sword + Math.floor(sword * share));
  });
});

describe('equipping', () => {
  const stocked = () => begin(['watchmans-sword', 'kitchen-shiv', 'goblin-cleaver', 'barrel-lid-shield', 'dented-breastplate']);

  it('adds the bonuses to the character, and they reach the battle and survive a level-up', () => {
    const plain = createParty(content, ['barbarian'].concat(['paladin', 'sorceress', 'ninja']))[0]!;
    let { game } = steps(content, stocked(), { type: 'equip', character: 'red', item: 'goblin-cleaver' }, { type: 'equip', character: 'blue', item: 'dented-breastplate' });
    expect(hero(game, 'red').str).toBe(plain.str + item('goblin-cleaver').bonuses.str!);
    expect(game.stash).not.toContain('goblin-cleaver');
    game = act(easy, game, { type: 'next-wave' }).game;
    expect(runOf(game).battle!.party[0]!.str).toBe(plain.str + item('goblin-cleaver').bonuses.str!);
    game = clearTo(easy, game, 1).game;
    const next = createParty(content, ['barbarian', 'paladin', 'sorceress', 'ninja'], 2);
    expect(hero(game, 'red').level).toBe(2);
    expect(hero(game, 'red').str).toBe(next[0]!.str + item('goblin-cleaver').bonuses.str!);
    expect(hero(game, 'blue').maxHp).toBe(next[1]!.maxHp + item('dented-breastplate').bonuses.maxHp!);
  });

  it('hits harder with a weapon', () => {
    const damage = (equip: boolean) => {
      let game = stocked();
      if (equip) game = act(content, game, { type: 'equip', character: 'red', item: 'goblin-cleaver' }).game;
      const tough = structuredClone(content);
      tough.combat.roll = { min: 1.7, max: 1.7 };
      for (const a of tough.archetypes) a.curves.hp.base = 100_000;
      game = act(tough, game, { type: 'next-wave' }).game;
      const { events } = act(tough, game, { type: 'round', commands: runOf(game).battle!.party.map((p) => ({ actor: p.id, ability: 'attack', target: 'enemy-1' })) });
      return ofType(events, 'damage').find((e) => e.source === 'red')!.amount;
    };
    expect(damage(true)).toBeGreaterThan(damage(false));
  });

  it('a two-handed weapon empties the off hand, and an off-hand item puts a two-handed weapon away', () => {
    let { game } = steps(content, stocked(), { type: 'equip', character: 'red', item: 'watchmans-sword' }, { type: 'equip', character: 'red', item: 'kitchen-shiv', slot: 'offHand' });
    expect(runOf(game).equipment['red']).toMatchObject({ mainHand: 'watchmans-sword', offHand: 'kitchen-shiv' });
    game = act(content, game, { type: 'equip', character: 'red', item: 'goblin-cleaver' }).game;
    expect(runOf(game).equipment['red']).toMatchObject({ mainHand: 'goblin-cleaver', offHand: null });
    expect([...game.stash].sort()).toEqual(['barrel-lid-shield', 'dented-breastplate', 'kitchen-shiv', 'watchmans-sword']);
    game = act(content, game, { type: 'equip', character: 'red', item: 'kitchen-shiv', slot: 'offHand' }).game;
    expect(runOf(game).equipment['red']).toMatchObject({ mainHand: null, offHand: 'kitchen-shiv' });
    expect(game.stash).toContain('goblin-cleaver');
  });

  it('refuses what the class cannot use, what is not in the stash, and gear changes at the wrong time', () => {
    const game = stocked();
    expect(() => act(content, game, { type: 'equip', character: 'green', item: 'goblin-cleaver' })).toThrow(/cannot put/);
    expect(() => act(content, game, { type: 'equip', character: 'blue', item: 'watchmans-sword', slot: 'offHand' })).toThrow(/cannot put/);
    expect(() => act(content, game, { type: 'equip', character: 'red', item: 'bone-flute' })).toThrow(/not in the stash/);
    expect(() => act(content, game, { type: 'unequip', character: 'red', slot: 'head' })).toThrow(/nothing in/);
    const camp = clearTo(easy, act(content, game, { type: 'equip', character: 'red', item: 'goblin-cleaver' }).game, 1).game;
    expect(runOf(camp).phase).toBe('camp');
    expect(stashOpen(runOf(camp))).toBe(false);
    expect(() => act(content, camp, { type: 'unequip', character: 'red', slot: 'mainHand' })).toThrow(/Cannot change gear/);
    expect(() => act(content, camp, { type: 'discard', item: 'watchmans-sword' })).toThrow(/Cannot open the stash/);
  });

  it('keeps a rested party full at the start, and never heals at a Tent', () => {
    let game = act(content, stocked(), { type: 'equip', character: 'blue', item: 'dented-breastplate' }).game;
    const full = hero(game, 'blue').maxHp, bonus = item('dented-breastplate').bonuses.maxHp!;
    expect(hero(game, 'blue').hp).toBe(full);
    game = clearTo(easy, game, 1).game;
    runOf(game).party.forEach((m) => { m.hp = m.maxHp; });
    game = act(content, game, { type: 'pitch-tent' }).game;
    const max = hero(game, 'blue').maxHp;
    game = act(content, game, { type: 'unequip', character: 'blue', slot: 'armor' }).game;
    expect(hero(game, 'blue')).toMatchObject({ hp: max - bonus, maxHp: max - bonus });
    game = act(content, game, { type: 'equip', character: 'blue', item: 'dented-breastplate' }).game;
    expect(hero(game, 'blue')).toMatchObject({ hp: max - bonus, maxHp: max });
  });

  it('leaves the game it was given untouched', () => {
    const game = stocked(), before = structuredClone(game);
    act(content, game, { type: 'equip', character: 'red', item: 'goblin-cleaver' });
    expect(() => act(content, game, { type: 'equip', character: 'green', item: 'goblin-cleaver' })).toThrow();
    expect(game).toEqual(before);
  });
});

describe('a class that starts with gear', () => {
  const start = (classIds: string[]) => startRun(content, newGame(), { classIds, seed: 1 }).game;
  const worn = (game: ReturnType<typeof start>, id: string) => runOf(game).equipment[id]!.mainHand;
  const change = (game: ReturnType<typeof start>, classId: string) => act(content, game, { type: 'change-class', character: 'red', classId }).game;

  it('wears it from the first wave, at full HP, with its Skill and double the bonuses', () => {
    const red = hero(start(['adventurer', 'monk', 'monk', 'monk']), 'red'), bare = createParty(content, ['adventurer', 'monk', 'monk', 'monk'])[0]!;
    expect(red.kit?.skills).toEqual(['bonk']);
    expect(red.str).toBe(bare.str + 2 * item('pilgrims-cudgel').bonuses.str!);
    expect(red.hp).toBe(red.maxHp);
  });

  it('gives it back when the class is changed before the first wave', () => {
    let game = start(['adventurer', 'monk', 'monk', 'monk']);
    game = change(game, 'barbarian');
    expect(worn(game, 'red')).toBeNull();
    expect(hero(game, 'red')).toEqual(createParty(content, ['barbarian', 'monk', 'monk', 'monk'])[0]);
    game = change(game, 'adventurer');
    expect(worn(game, 'red')).toBe('pilgrims-cudgel');
    expect(hero(game, 'red').kit?.skills).toEqual(['bonk']);
    expect(game.stash).toEqual([]);
  });

  it('keeps its Skills through a level-up and a save', () => {
    const game = clearTo(easy, start(['adventurer', 'monk', 'monk', 'monk']), 1).game;
    expect(hero(game, 'red').kit).toEqual({ skills: ['bonk'], weaponStr: 2 * item('pilgrims-cudgel').bonuses.str! });
    expect(decodeSave(content, encodeSave(content, game))).toEqual(game);
  });
});
