import { describe, expect, it } from 'vitest';
import { content } from '../data/index';
import type { Content } from '../engine/content';
import { createParty, levelUpParty, statsWith } from '../engine/party';
import { act } from '../engine/run';
import { noBonuses } from '../engine/gear';
import { characterAtLevel, numberScale } from '../engine/stats';
import { decodeSave, encodeSave } from '../save/format';
import { steadyPolicy } from '../sim/policy';
import { playRun } from '../sim/run';
import { only, play, scene, testContent } from './combat/helpers';
import { begin, runOf } from './run/helpers';

const withScale = (base: number, perWave: number): Content => testContent((c) => { c.combat.numberScale = { base, perWave }; });
const plain = withScale(1, 0), big = withScale(1, 0.0225);

describe('the number scale changes the size of the numbers and not the fights', () => {
  it('leaves wave 1 alone', () => expect(numberScale(content.combat, 1)).toBe(1));

  it('scales damage by both sides, heals and maximum HP alike, and leaves shares of maximum HP as shares', () => {
    const by = numberScale(big.combat, 50), spawns = [{ enemy: 'rat' }];
    const run = (c: Content) => { const s = scene(c, { level: 50, spawns }); for (const p of s.party) p.hp = Math.round(p.maxHp / 3); return { s, ...play(c, s, { green: ['heal3', 'red'], yellow: ['fire3'] }) }; };
    const a = run(plain), b = run(big);
    expect(b.s.party.map((p) => p.maxHp / by)).toEqual(a.s.party.map((p) => expect.closeTo(p.maxHp, 0)));
    const sizes = (r: ReturnType<typeof run>, type: 'damage' | 'heal') => only(r.events, type).map((e) => e.amount);
    for (const type of ['damage', 'heal'] as const) {
      const [small, large] = [sizes(a, type), sizes(b, type)];
      expect(small.length).toBeGreaterThan(0);
      expect(large.length).toBe(small.length);
      large.forEach((n, i) => expect(Math.abs(n / by - small[i]!)).toBeLessThanOrEqual(1));
    }
  });

  it('plays whole runs to the same wave with the same rounds, apart from rare rounding', () => {
    let same = 0, waves = 0;
    for (let seed = 0; seed < 12; seed++) {
      // A whole-number scale that never grows has no rounding difference beyond the multipliers, so almost every wave matches.
      const [a, b] = [withScale(1, 0), withScale(3, 0)].map((c) => playRun(c, { classIds: content.targets.referenceParties[1]!, seed, policy: steadyPolicy, between: 'run-rules' }));
      const n = Math.min(a!.waves.length, b!.waves.length);
      for (let i = 0; i < n; i++) { waves++; if (a!.waves[i]!.rounds !== b!.waves[i]!.rounds) break; same++; }
    }
    expect(same / waves).toBeGreaterThan(0.8);
  });

  it('keeps the same share of HP missing as the scale grows, for the KO\'d and for a character behind in levels', () => {
    const steady = (c: Content) => levelUpParty(c, createParty(c, ['monk', 'bishop', 'monk', 'monk'], 60).map((p, i) => ({ ...p, hp: i === 3 ? 0 : Math.round(p.maxHp / 2) })), 61).party;
    const a = steady(plain), b = steady(big);
    b.forEach((p, i) => expect(p.hp / p.maxHp).toBeCloseTo(a[i]!.hp / a[i]!.maxHp, 2));
    expect(b[3]!.maxHp).toBe(statsWith(big, 'monk', 60, noBonuses(), 61).maxHp);
  });

  it('scales the HP that gear adds', () => {
    const gear = { ...noBonuses(), maxHp: 100 }, bare = characterAtLevel(content.classes.find((c) => c.id === 'monk')!, 50).maxHp;
    expect(statsWith(big, 'monk', 50, gear).maxHp).toBe(Math.round((bare + 100) * numberScale(big.combat, 50)));
  });
});

describe('damageByWorld', () => {
  it('scales the attacks, heavy hits and orisons of its world only', () => {
    const hits = (wave: number, by: number, enemy: string) => {
      const c = testContent((x) => { for (const a of x.archetypes) a.damageByWorld = [1, 1, 1, by, 1, 1]; for (const e of x.enemies) if (e.ability) e.ability.chance = 1; });
      return only(play(c, scene(c, { level: wave, wave, spawns: [{ enemy }] })).events, 'damage').filter((e) => e.source === 'enemy-1').map((e) => e.amount);
    };
    const inWorld = (w: number, archetype: string) => content.enemies.find((e) => e.world === content.waves.worlds[w]!.id && e.archetype === archetype)!.id;
    for (const archetype of ['weakling', 'bruiser', 'caster']) {
      const [full, half] = [hits(50, 1, inWorld(3, archetype)), hits(50, 0.5, inWorld(3, archetype))];
      expect(full.length).toBeGreaterThan(0);
      expect(half).toEqual(full.map((n) => Math.round(n / 2)));
      expect(hits(65, 0.5, inWorld(4, archetype))).toEqual(hits(65, 1, inWorld(4, archetype)));
    }
  });
});

describe('saves from before the scale', () => {
  it('moves a fight in progress to the new size with the same shares', () => {
    const game = act(plain, begin(), { type: 'next-wave' }).game, run = runOf(game);
    // A fight at wave 80, as the old version would have saved it.
    run.wave = run.battle!.wave = 80;
    run.battle!.party[1]!.hp = 0;
    run.battle!.party[2]!.hp = 7;
    const { numberScale: _dropped, ...old } = JSON.parse(encodeSave(plain, game)) as Record<string, unknown>;
    const loaded = runOf(decodeSave(big, JSON.stringify(old))), by = numberScale(big.combat, 80);
    expect(loaded.battle!.party.map((p) => p.maxHp)).toEqual(run.battle!.party.map((p) => Math.round(p.maxHp * by)));
    expect(loaded.battle!.enemies.map((e) => e.maxHp)).toEqual(run.battle!.enemies.map((e) => Math.round(e.maxHp * by)));
    expect(loaded.battle!.party[1]!.hp).toBe(0);
    expect(loaded.battle!.party[2]!.hp).toBe(Math.round(7 * by));
  });
});
