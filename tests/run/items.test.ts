import { describe, expect, it } from 'vitest';
import { content } from '../../data/index';
import { findItem, greenId, itemOf } from '../../engine/items';
import { Rng } from '../../engine/rng';
import { act, lastWave, offersFor } from '../../engine/run';
import { createParty } from '../../engine/party';
import { gearBonuses, kitOf } from '../../engine/gear';
import { decodeSave, encodeSave } from '../../save/format';
import { begin, clearTo, easy, hero, play, runOf } from './helpers';

const whites = content.items.filter((i) => i.rarity === 'white' && !i.starter);
const line = (i: (typeof whites)[number]): string => [i.slot, i.category, i.slot === 'mainHand' ? `${i.family} ${i.twoHanded}` : ''].join();

describe('white items', () => {
  it('come in four tiers of every line, each stronger than the last, with no gap between them', () => {
    const lines = new Map<string, typeof whites>();
    for (const i of whites) lines.set(line(i), [...(lines.get(line(i)) ?? []), i]);
    expect(lines.size).toBe(17);
    for (const [name, tiers] of lines) {
      expect(tiers, name).toHaveLength(4);
      tiers.slice(1).forEach((tier, i) => {
        expect(tier.band[0], tier.name).toBeLessThanOrEqual(tiers[i]!.band[1]);
        expect(Math.max(...Object.values(tier.bonuses) as number[]), tier.name).toBeGreaterThan(Math.max(...Object.values(tiers[i]!.bonuses) as number[]));
      });
      expect(tiers[0]!.band[0]).toBe(1);
    }
  });
});

describe('green items', () => {
  it("is Rett's example: a Shortsword of Bears", () => {
    expect(itemOf(content, 'shortsword').bonuses).toEqual({ str: 3 });
    expect(itemOf(content, greenId('shortsword', 'bears', 3))).toMatchObject({ name: 'Shortsword of Bears', rarity: 'green', bonuses: { str: 4, maxHp: 5 } });
  });

  it('have every single stat and every pair once', () => {
    const stats = ['str', 'def', 'int', 'mnd', 'maxHp', 'maxMp'], sets = content.aspects.map((a) => [...a.stats].sort().join());
    expect(new Set(sets).size).toBe(21);
    expect(sets).toHaveLength(21);
    for (const s of stats) expect(sets.filter((x) => x.split(',').includes(s)), s).toHaveLength(6);
  });

  it('beat their white item in every stat of the aspect, and grow with the wave', () => {
    for (const white of whites) for (const a of content.aspects) {
      const [early, late] = white.band.map((wave) => itemOf(content, greenId(white.id, a.id, wave)).bonuses);
      for (const s of a.stats) {
        expect(early![s]!, `${white.name} ${a.name}`).toBeGreaterThan(white.bonuses[s] ?? 0);
        expect(late![s]!, `${white.name} ${a.name}`).toBeGreaterThanOrEqual(early![s]!);
      }
    }
  });

  it('exist only for a white item, a known aspect and a wave where it drops', () => {
    for (const id of ['shortsword+bears@90', 'shortsword+bears@0', 'shortsword+cats@3', 'hood-of-carcosa+bears@80', 'simple-club+bears@1', 'shortsword+bears', 'shortsword+bears@3@4']) expect(findItem(content, id), id).toBeUndefined();
  });
});

describe('what drops', () => {
  const offered = (wave: number, runs: number): string[] => { const rng = Rng.fromSeed(`drops-${wave}`); return Array.from({ length: runs }, () => offersFor(content, wave, rng)).flat().flatMap((o) => o.options).map((id) => itemOf(content, id).rarity); };

  it('follows the weights of the world', () => {
    content.itemDrops.normal.forEach((weights, w) => {
      const wave = w * content.waves.wavesPerWorld + 9, got = offered(wave, 2000), total = Object.values(weights).reduce((a, b) => a + b, 0);
      // A tier that runs out in one offer falls to the one below, so the rare ones can be a little short.
      for (const [tier, weight] of Object.entries(weights)) expect(Math.abs(got.filter((r) => r === tier).length / got.length - weight / total), `${tier}, wave ${wave}`).toBeLessThan(0.03);
    });
  });

  it('has a row for every world, and orange only in the last', () => {
    for (const rows of [content.itemDrops.normal, content.itemDrops.boss]) {
      expect(rows).toHaveLength(content.waves.worlds.length);
      rows.slice(0, -1).forEach((r) => expect(r.orange).toBe(0));
    }
    expect(content.items.filter((i) => i.rarity === 'orange')).toHaveLength(6);
  });

  it('offers at most one orange item a run', () => {
    let some = 0;
    for (let seed = 0; seed < 40; seed++) {
      let game = clearTo(easy, begin([], undefined, `orange-${seed}`), 1).game, count = 0;
      // The same party, moved to the end of world 5.
      runOf(game).wave = 75;
      runOf(game).party = createParty(content, runOf(game).party.map((m) => m.classId), 75);
      const orange = (ids: string[]): number => ids.filter((id) => itemOf(content, id).rarity === 'orange').length;
      while (runOf(game).phase !== 'victory') {
        game = play(easy, game, (r) => r.phase === 'victory' || (r.phase === 'reward' && r.offers[0]!.kind === 'gear')).game;
        if (runOf(game).phase === 'victory') break;
        count += orange(runOf(game).offers[0]!.options);
        const option = runOf(game).offers[0]!.options[0]!;
        game = act(easy, game, { type: 'take-reward', option, discard: [option] }).game;
      }
      expect(runOf(game).wave).toBe(lastWave(content));
      expect(count).toBeLessThanOrEqual(1);
      expect(runOf(game).orangeOffered ?? 0).toBe(count);
      expect(decodeSave(content, encodeSave(content, game))).toEqual(game);
      some += count;
    }
    expect(some).toBeGreaterThan(5);
    expect(some).toBeLessThan(40);
  });
});

describe('a save from before the tiers', () => {
  const old = (text: string): string => text.replace('"version":2', '"version":1');

  it('swaps every retired item for one that fits the same classes', () => {
    for (const [was, now] of Object.entries(content.retiredItems)) {
      expect(findItem(content, was), was).toBeUndefined();
      expect(itemOf(content, now).rarity, now).toBe('white');
    }
  });

  it('carries on in the middle of a fight, in the new items and with their stats', () => {
    let game = act(content, begin(['woodaxe', 'chainmail', 'dagger', 'the-last-argument']), { type: 'equip', character: 'red', item: 'woodaxe' }).game;
    game = act(content, game, { type: 'equip', character: 'blue', item: 'chainmail' }).game;
    game = act(content, game, { type: 'next-wave' }).game;
    const before = structuredClone(game), run = runOf(before);
    run.equipment['red']!.mainHand = 'goblin-cleaver';
    run.equipment['blue']!.armor = 'dented-breastplate';
    before.stash = ['kitchen-shiv', 'the-last-argument'];
    before.fallen = { wave: 9, items: ['gravediggers-knife', 'hood-of-carcosa'] };
    for (const party of [run.party, run.battle!.party]) { party[0]!.str += 7; party[1]!.maxHp += 40; party[1]!.hp = party[1]!.maxHp; }
    const read = decodeSave(content, old(encodeSave(content, before)));
    expect(read).toEqual({ ...game, fallen: { wave: 9, items: ['stiletto', 'hood-of-carcosa'] } });
    expect(hero(read, 'red').str).toBe(hero(game, 'red').str);
  });
});

it('passives reach battle for any class, in full from either hand, and are not doubled', () => {
  const worn = { mainHand: 'scorpion-claws', offHand: 'mi-go-pincers', armor: null, head: null };
  const want = ['scorpion-claws', 'mi-go-pincers'].flatMap((id) => itemOf(content, id).passives!);
  expect(kitOf(content, worn, 'monk')).toEqual({ skills: [], weaponStr: 0, passives: want });
  expect(kitOf(content, worn, 'adventurer')!.passives).toEqual(want);
  expect(gearBonuses(content, worn, 'monk').str).toBe(itemOf(content, 'scorpion-claws').bonuses.str! + Math.floor(itemOf(content, 'mi-go-pincers').bonuses.str! / 2));
});
