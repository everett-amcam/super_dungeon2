import { describe, expect, it } from 'vitest';
import { content } from '../../data/index';
import { find } from '../../engine/content';
import { createParty } from '../../engine/party';
import { itemOf } from '../../engine/items';
import { Rng } from '../../engine/rng';
import { act, classChangeOpen, itemsInBand, offersFor, stashOpen, type Game } from '../../engine/run';
import { begin, clearTo, easy, fight, hero, ofType, play, runOf, steps, variant } from './helpers';

const { wavesPerWorld, rewards } = content.waves;
const SLOTS = content.run.stash.slots;

describe('rewards', () => {
  it('offers consumables after a normal wave, gear after a gear wave, and gear from further ahead after a boss', () => {
    for (let wave = 1; wave <= wavesPerWorld * content.waves.worlds.length; wave++) {
      const offers = offersFor(content, wave, Rng.fromSeed(wave)), inWorld = wave % wavesPerWorld;
      const from = inWorld === 0 ? wave + rewards.bossLookaheadWaves : wave;
      expect(offers.map((o) => o.kind), `wave ${wave}`).toEqual(inWorld === 0 ? Array(rewards.bossGearPicks).fill('gear') : [rewards.gearWaves.includes(inWorld) ? 'gear' : 'consumable']);
      for (const offer of offers) {
        expect(new Set(offer.options).size).toBe(offer.options.length);
        if (offer.kind === 'gear') {
          expect(offer.options).toHaveLength(rewards.offers);
          for (const id of offer.options) expect(itemsInBand(content, from), `wave ${wave}`).toContain(id.split('+')[0]);
        } else {
          for (const c of content.run.consumables) if (c.offerChance === undefined) expect(offer.options).toContain(c.id);
          for (const id of offer.options) find(content.run.consumables, id);
        }
      }
    }
  });

  it('gives 6 gear picks a world', () => {
    let gear = 0;
    for (let wave = 1; wave <= wavesPerWorld; wave++) gear += offersFor(content, wave, Rng.fromSeed(1)).filter((o) => o.kind === 'gear').length;
    expect(gear).toBe(6);
  });

  it('reaches every item in a band sooner or later', () => {
    const seen = new Set<string>(), rng = Rng.fromSeed('spread');
    for (let i = 0; i < 300; i++) for (const id of offersFor(content, 3, rng)[0]!.options) seen.add(id);
    expect([...new Set([...seen].map((id) => id.split('+')[0]))].sort()).toEqual(itemsInBand(content, 3).sort());
    expect(new Set([...seen].flatMap((id) => id.match(/\+([a-z]+)@/)?.[1] ?? [])).size).toBe(content.aspects.length);
  });

  it('offers a revive on some normal waves only, about as often as run.json says', () => {
    const scroll = content.run.consumables.find((c) => c.restores.reviveHpShare !== undefined)!, rng = Rng.fromSeed('scrolls');
    let with_ = 0;
    for (let i = 0; i < 3000; i++) if (offersFor(content, 1, rng)[0]!.options.includes(scroll.id)) with_++;
    expect(scroll.offerChance).toBeLessThan(1);
    expect(Math.abs(with_ / 3000 - scroll.offerChance!)).toBeLessThan(0.03);
  });

  it('a consumable works at once', () => {
    const always = structuredClone(easy);
    for (const c of always.run.consumables) delete c.offerChance;
    let game = play(always, begin(), (run) => run.phase === 'reward').game;
    expect(runOf(game).offers[0]!.kind).toBe('consumable');
    runOf(game).party.forEach((m, i) => { m.hp = i === 0 ? 0 : 1; m.mp = 0; });
    const scroll = content.run.consumables.find((c) => c.restores.reviveHpShare !== undefined)!;
    expect(() => act(easy, game, { type: 'take-reward', option: 'shortsword' })).toThrow(/not on offer/);
    expect(() => act(easy, game, { type: 'next-wave' })).toThrow(/Cannot start a wave/);
    game = act(easy, game, { type: 'take-reward', option: scroll.id }).game;
    expect(hero(game, 'red').hp).toBe(Math.round(hero(game, 'red').maxHp * scroll.restores.reviveHpShare!));
    expect(runOf(game).phase).toBe('camp');
  });

  const atGearOffer = (stash: string[] = []): Game => play(easy, begin(stash), (run) => run.phase === 'reward' && run.offers[0]!.kind === 'gear').game;

  it('a picked item goes to the stash, or straight onto a character', () => {
    const game = atGearOffer(), options = runOf(game).offers[0]!.options;
    expect(runOf(game).wave).toBe(rewards.gearWaves[0]);
    const kept = act(easy, game, { type: 'take-reward', option: options[1]! }).game;
    expect(kept.stash).toEqual([options[1]]);
    // Find an option someone can wear, and wear it on the spot.
    const worn = options.flatMap((option) => runOf(game).party.map((m) => { try { return act(easy, game, { type: 'take-reward', option, equip: { character: m.id } }).game; } catch { return undefined; } })).find((g) => g !== undefined)!;
    expect(worn.stash).toEqual([]);
    expect(Object.values(runOf(worn).equipment).flatMap((e) => Object.values(e)).filter((id) => id !== null && !itemOf(content, id).starter)).toHaveLength(1);
    expect(runOf(worn).phase).toBe('camp');
  });

  it('with a full stash, something has to be discarded', () => {
    const full = Array(SLOTS).fill('dagger') as string[], game = atGearOffer(full), option = runOf(game).offers[0]!.options[0]!;
    expect(() => act(easy, game, { type: 'take-reward', option })).toThrow(/Choose 1 more to discard/);
    expect(() => act(easy, game, { type: 'take-reward', option, discard: ['bone-flute'] })).toThrow(/not in the stash/);
    const swapped = act(easy, game, { type: 'take-reward', option, discard: ['dagger'] }).game;
    expect(swapped.stash).toHaveLength(SLOTS);
    expect(swapped.stash).toContain(option);
    expect(act(easy, game, { type: 'take-reward', option, discard: [option] }).game.stash).toEqual(full);
  });

  it('a boss gives two gear picks, then the Tavern', () => {
    let game = play(easy, begin(), (run) => run.phase === 'reward' && run.wave === wavesPerWorld).game;
    expect(runOf(game).offers).toHaveLength(rewards.bossGearPicks);
    game = act(easy, game, { type: 'take-reward', option: runOf(game).offers[0]!.options[0]! }).game;
    expect(runOf(game).phase).toBe('reward');
    game = act(easy, game, { type: 'take-reward', option: runOf(game).offers[0]!.options[0]! }).game;
    expect(runOf(game).phase).toBe('tavern');
    expect(game.stash.length).toBeGreaterThanOrEqual(rewards.bossGearPicks);
  });

  it('offers do not depend on how the fights went', () => {
    const offers = (c: typeof content) => ofType(play(c, begin(), (run) => run.wave === 6 && run.phase === 'camp').events, 'offer');
    const slow = variant((c) => { for (const a of c.archetypes) Object.assign(a.curves, { hp: { base: 3, perWave: 0, perWorld: 0 }, str: { base: 1, perWave: 0, perWorld: 0 }, int: { base: 1, perWave: 0, perWorld: 0 } }); });
    expect(offers(slow)).toEqual(offers(easy));
    expect(offers(easy).length).toBe(6);
  });
});

describe('the Tent', () => {
  const camp = (stash: string[] = []): Game => clearTo(easy, begin(stash), 1).game;

  it('the party starts with one and holds one at most', () => {
    expect(runOf(begin()).tents).toBe(content.run.tent.startWith);
    const game = play(easy, begin(), (run) => run.phase === 'tavern').game;
    expect(runOf(game).tents).toBe(content.run.tent.max);
  });

  it('restores half of HP and MP, leaves the KO\'d down, and opens the stash but not class changes', () => {
    let game = camp(['dagger']);
    runOf(game).party.forEach((m, i) => { m.hp = i === 0 ? 0 : 1; m.mp = 0; });
    expect(stashOpen(runOf(game))).toBe(false);
    game = act(content, game, { type: 'pitch-tent' }).game;
    const { hpShare, mpShare } = content.run.tent.restores;
    for (const m of runOf(game).party) {
      expect(m.hp).toBe(m.id === 'red' ? 0 : 1 + Math.round(m.maxHp * hpShare!));
      expect(m.mp).toBe(m.id === 'red' ? 0 : Math.round(m.maxMp * mpShare!));
    }
    expect(runOf(game).tents).toBe(0);
    expect(stashOpen(runOf(game))).toBe(true);
    expect(classChangeOpen(runOf(game))).toBe(false);
    game = act(content, game, { type: 'equip', character: 'yellow', item: 'dagger' }).game;
    expect(() => act(content, game, { type: 'change-class', character: 'red', classId: 'monk' })).toThrow(/Cannot change class/);
    expect(() => act(content, game, { type: 'pitch-tent' })).toThrow(/Cannot pitch a Tent/);
    // The stash closes again when the next wave starts and the Tent is gone at the next camp.
    game = clearTo(easy, game, 2).game;
    expect(stashOpen(runOf(game))).toBe(false);
    expect(() => act(content, game, { type: 'pitch-tent' })).toThrow(/no Tent/);
  });
});

describe('the Tavern', () => {
  const tavern = (stash: string[] = []): Game => play(easy, begin(stash), (run) => run.phase === 'tavern').game;

  it('comes after each boss and restores everyone, with gauges and Auras cleared', () => {
    let game = play(easy, begin(), (run) => run.wave === wavesPerWorld && run.phase === 'reward').game;
    Object.assign(hero(game, 'red'), { hp: 0 });
    Object.assign(hero(game, 'blue'), { gauge: 80, aura: 'protection', hp: 1 });
    game = play(easy, game, (run) => run.phase === 'tavern').game;
    expect(runOf(game).wave).toBe(wavesPerWorld);
    for (const m of runOf(game).party) expect(m).toMatchObject({ hp: m.maxHp, mp: m.maxMp, gauge: 0, aura: null, statuses: [] });
    expect(stashOpen(runOf(game))).toBe(true);
    expect(() => act(content, game, { type: 'pitch-tent' })).toThrow();
    expect(runOf(act(easy, game, { type: 'next-wave' }).game)).toMatchObject({ phase: 'battle', wave: wavesPerWorld + 1 });
  });

  it('changes class and keeps the level, with stats for the new class', () => {
    const game = tavern(), level = hero(game, 'green').level;
    expect(level).toBe(wavesPerWorld + 1);
    const changed = act(content, game, { type: 'change-class', character: 'green', classId: 'monk' }).game;
    const monk = createParty(content, ['monk', 'monk', 'monk', 'monk'], level)[2]!;
    expect(hero(changed, 'green')).toEqual({ ...monk, mnd: monk.mnd + find(content.items, 'simple-robe').bonuses.mnd! });   // The robe still fits. The rod does not.
    expect(() => act(content, game, { type: 'change-class', character: 'green', classId: 'knight' })).toThrow();
  });

  it('gear the new class cannot use goes back to the stash', () => {
    let { game } = steps(content, tavern(['woodaxe', 'dagger', 'dagger']),
      { type: 'equip', character: 'red', item: 'woodaxe' }, { type: 'equip', character: 'yellow', item: 'dagger' }, { type: 'equip', character: 'yellow', item: 'dagger', slot: 'offHand' });
    const before = game.stash.length;
    game = steps(content, game, { type: 'change-class', character: 'red', classId: 'sorceress' }, { type: 'change-class', character: 'yellow', classId: 'sorceress' }).game;
    expect(runOf(game).equipment['red']!.mainHand).toBeNull();
    expect(runOf(game).equipment['yellow']).toMatchObject({ mainHand: 'dagger', offHand: null });
    expect(game.stash.length).toBe(before + 2);
    expect(hero(game, 'yellow').str).toBe(createParty(content, ['sorceress'].concat(['monk', 'monk', 'monk']), hero(game, 'yellow').level)[0]!.str + find(content.items, 'dagger').bonuses.str!);
  });

  it('two characters may wear the same class', () => {
    const game = act(content, tavern(), { type: 'change-class', character: 'red', classId: 'paladin' }).game;
    expect(runOf(game).party.filter((m) => m.classId === 'paladin')).toHaveLength(2);
    expect(fight(easy, act(easy, game, { type: 'next-wave' }).game).game.run!.phase).not.toBe('over');
  });
});
