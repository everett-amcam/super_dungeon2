import { describe, expect, it } from 'vitest';
import { find } from '../../engine/content';
import { heavyHitDamage, magicDamage, physicalDamage, spellbladeDamage } from '../../engine/damage';
import type { BattleState } from '../../engine/types';
import { damageBy, enemy, give, member, only, play, ROLL, scene, testContent } from './helpers';

/** Every damaging Spell does 25% more finished damage (Rett, 2026-12-31). */
const SPELL_BOOST = 1.25;

const content = testContent();
const { combat } = content;
const empower = (rank: number) => ({ type: 'empower', rank, turns: 4 }) as const;
const fury = { type: 'fury', turns: 4 } as const;
const attackOf = (s: BattleState, id: string) => physicalDamage(member(s, id), enemy(s), ROLL, combat);

describe('Empower, Rage and Fury', () => {
  it('Attack is the plain formula and Rage doubles the finished damage', () => {
    const state = scene(content, { classes: ['barbarian', 'barbarian', 'monk', 'monk'] });
    const { events } = play(content, state, { blue: ['rage', 'enemy-1'] });
    expect(damageBy(events, 'red')).toEqual([attackOf(state, 'red')]);
    expect(damageBy(events, 'blue')).toEqual([attackOf(state, 'blue') * 2]);
  });

  it.each([[1, 1.25], [2, 1.5], [3, 2]])('Empower %i multiplies by %f', (rank, by) => {
    const state = scene(content);
    give(member(state, 'red'), empower(rank));
    expect(damageBy(play(content, state).events, 'red')).toEqual([Math.round(attackOf(state, 'red') * by)]);
  });

  it('caps Empower times Rage, and gives the second hit from Fury neither Rage nor the cap', () => {
    const strong = testContent((c) => { c.combat.empowerMultiplier = [1.25, 1.5, 3]; });
    const state = scene(strong);
    give(member(state, 'red'), empower(3), fury);
    const base = attackOf(state, 'red');
    // 3 x 2 would be 6. The second hit is Empower alone.
    expect(damageBy(play(strong, state, { red: ['rage', 'enemy-1'] }).events, 'red')).toEqual([base * 4, base * 3]);
  });

  it("keeps Challenge's double damage outside the cap, and only for Attack", () => {
    const capped = testContent((c) => { c.combat.damageMultiplierCap = 2; });
    const state = scene(capped, { classes: ['paladin', 'monk', 'monk', 'monk'] });
    give(member(state, 'red'), empower(3), fury);
    member(state, 'red').challenge = 'enemy-1';
    member(state, 'blue').challenge = 'enemy-1';
    const { events } = play(capped, state, { blue: ['focus', 'enemy-1'] });
    expect(damageBy(events, 'red')).toEqual([attackOf(state, 'red') * 4, attackOf(state, 'red') * 4]);
    expect(damageBy(events, 'blue')).toEqual([Math.round(attackOf(state, 'blue') * 1.8)]);
  });

  it('does not raise ordinary spells', () => {
    const state = scene(content);
    give(member(state, 'yellow'), empower(3), fury);
    const power = combat.spellTierPower['3']!;
    expect(damageBy(play(content, state, { yellow: ['fire3'] }).events, 'yellow')).toEqual([Math.round(magicDamage(member(state, 'yellow'), enemy(state), power, ROLL, combat) * SPELL_BOOST)]);
  });

  it('the Spell boost covers every damaging Spell and no Spellblade', () => {
    const boosts = (kind: string) => content.abilities.filter((a) => a.kind === kind).flatMap((a) => a.effects).flatMap((e) => (e.do === 'damage' ? [e.multiplier] : []));
    expect(boosts('spell')).toEqual(Array(13).fill(SPELL_BOOST));
    expect(boosts('spellblade')).toEqual(Array(4).fill(1));
  });

  it('Fury doubles Rapid and leaves Kick alone', () => {
    const state = scene(content, { classes: ['monk', 'monk', 'monk', 'monk'] });
    for (const p of state.party) give(p, fury);
    const { events } = play(content, state, { red: ['rapid'], blue: ['kick'], green: ['focus', 'enemy-1'] });
    expect(['red', 'blue', 'green', 'yellow'].map((id) => damageBy(events, id).length)).toEqual([4, 1, 2, 2]);
    expect(damageBy(events, 'red')[0]).toBe(Math.round(attackOf(state, 'red') * 0.45));
  });

  it('drops the second hit when the first one kills', () => {
    const state = scene(content, { spawns: [{ enemy: 'rat' }, { enemy: 'rat' }] });
    enemy(state, 1).hp = 1;
    give(member(state, 'red'), fury);
    const { events } = play(content, state, { blue: ['zen'], green: ['heal1', 'red'], yellow: ['attack', 'enemy-2'] });
    expect(damageBy(events, 'red')).toHaveLength(1);
  });
});

describe('stat changes', () => {
  it('Frost lowers an enemy DEF, so later hits are harder, after its own damage', () => {
    const tied = testContent((c) => { c.combat.speedRoll = 1; });
    const state = scene(tied, { classes: ['sorceress', 'barbarian', 'monk', 'monk'] });
    const { events } = play(tied, state, { red: ['frost3'] });
    const e = enemy(state), lowered = { ...e, def: e.def - Math.ceil(e.def * 0.25) };
    expect(damageBy(events, 'blue')).toEqual([physicalDamage(member(state, 'blue'), lowered, ROLL, combat)]);
  });

  it('is replaced on enemies and kept on the party', () => {
    const always = testContent((c) => { for (const e of c.enemies) if (e.ability) e.ability.chance = 1; });
    const state = scene(always, { classes: ['sorceress', 'monk', 'monk', 'monk'], spawns: [{ enemy: 'kobold' }] });
    for (const actor of [enemy(state), member(state, 'blue')]) give(actor, { type: 'stat-down', stat: 'str', share: 0.25, turns: 3 });
    const { state: after } = play(always, state, { red: ['fire1'] });
    expect(enemy(after).statuses).toEqual([{ type: 'stat-down', stat: 'str', share: 0.15, turns: 0 }]);
    expect(member(after, 'blue').statuses).toEqual([{ type: 'stat-down', stat: 'str', share: 0.25, turns: 2 }]);
  });

  it('Justice raises STR before the formula, a stat drop comes off the raised value, and two Justices count once', () => {
    const state = scene(content, { classes: ['barbarian', 'paladin', 'paladin', 'monk'] });
    member(state, 'blue').aura = 'justice';
    member(state, 'green').aura = 'justice';
    give(member(state, 'red'), { type: 'stat-down', stat: 'str', share: 0.25, turns: 3 });
    const raised = Math.round(member(state, 'red').str * 1.25), str = raised - Math.ceil(raised * 0.25);
    expect(damageBy(play(content, state).events, 'red')).toEqual([physicalDamage({ ...member(state, 'red'), str }, enemy(state), ROLL, combat)]);
  });

  it('Wisdom raises INT and MND by 10% and restores 5% of MP', () => {
    const state = scene(content, { classes: ['sorceress', 'paladin', 'bishop', 'monk'] });
    member(state, 'blue').aura = 'wisdom';
    member(state, 'red').mp = 100;
    const { state: after, events } = play(content, state, { red: ['fire1'] });
    const boosted = { ...member(state, 'red'), int: Math.round(member(state, 'red').int * 1.1) };
    expect(damageBy(events, 'red')).toEqual([Math.round(magicDamage(boosted, enemy(state), combat.spellTierPower['1']!, ROLL, combat) * SPELL_BOOST)]);
    expect(member(after, 'red').mp).toBe(100 - 5 + Math.round(member(state, 'red').maxMp * 0.05));
    expect(only(events, 'mp').some((e) => e.target === 'yellow' || e.target === 'blue')).toBe(false);
  });
});

describe('damage taken', () => {
  const drawn = (heavy: boolean) => testContent((c) => { for (const e of c.enemies) if (e.ability) e.ability.chance = heavy ? 1 : 0; });

  it("a guarding Paladin under Protection takes 22.5% of a Challenged enemy's hit", () => {
    for (const heavy of [true, false]) {
      const c = drawn(heavy);
      const state = scene(c, { classes: ['paladin', 'monk', 'monk', 'monk'], spawns: [{ enemy: 'goblin' }] });
      Object.assign(member(state, 'red'), { aura: 'protection', challenge: 'enemy-1' });
      const full = heavy ? heavyHitDamage(enemy(state), member(state, 'red'), combat) : physicalDamage(enemy(state), member(state, 'red'), ROLL, combat);
      expect(damageBy(play(c, state, { red: ['guard'] }).events, 'enemy-1')).toEqual([Math.round(full * 0.225)]);
    }
  });

  it('Challenge neither draws nor halves an orison, but Guard and Protection reduce it', () => {
    const c = drawn(true);
    const state = scene(c, { classes: ['paladin', 'monk', 'monk', 'monk'], spawns: [{ enemy: 'kobold' }] });
    Object.assign(member(state, 'red'), { aura: 'protection', challenge: 'enemy-1' });
    const { events } = play(c, state, { red: ['guard'] });
    const full = magicDamage(enemy(state), member(state, 'red'), combat.orisonPower, ROLL, combat);
    expect(damageBy(events, 'enemy-1', 'red')).toEqual([Math.round(full * 0.45)]);
    expect(damageBy(events, 'enemy-1')).toHaveLength(4);
  });

  it('Rage raises breath and poison by its damage-taken multiplier, and Guard halves both', () => {
    const state = scene(content, { classes: ['barbarian', 'paladin', 'monk', 'monk'], wave: 15, spawns: [{ enemy: 'white-dragon' }] });
    enemy(state).str = 0;
    for (const p of state.party) give(p, { type: 'poison', turns: 3, maxHpShare: 0.05 });
    const { events } = play(content, state, { red: ['rage', 'enemy-1'], blue: ['guard'] });
    const taken = (id: string, kind: string) => only(events, 'damage').find((e) => e.target === id && e.kind === kind)!.amount / member(state, id).maxHp;
    const raging = content.combat.rage.damageTakenMultiplier;
    expect(taken('red', 'breath')).toBeCloseTo(0.25 * raging, 2);
    expect(taken('red', 'poison')).toBeCloseTo(0.05 * raging, 2);
    expect(taken('blue', 'breath')).toBeCloseTo(0.125, 2);
    expect(taken('blue', 'poison')).toBeCloseTo(0.025, 2);
    expect(taken('green', 'breath')).toBeCloseTo(0.25, 2);
  });

  it('never drops below the minimum damage', () => {
    const state = scene(content, { classes: ['paladin', 'monk', 'monk', 'monk'] });
    enemy(state).str = 0;
    Object.assign(member(state, 'red'), { aura: 'protection', challenge: 'enemy-1' });
    expect(damageBy(play(content, state, { red: ['guard'] }).events, 'enemy-1')).toEqual([1]);
  });
});

describe('healing from damage', () => {
  it('Lifelink and Life together heal 75% of physical damage and 25% of spell damage', () => {
    const state = scene(content, { classes: ['ninja', 'paladin', 'sorceress', 'monk'] });
    member(state, 'blue').aura = 'life';
    enemy(state).str = 0;
    for (const id of ['red', 'green']) { give(member(state, id), { type: 'lifelink', turns: 4, share: 0.5 }); Object.assign(member(state, id), { maxHp: 100_000, hp: 1000 }); }
    const { events } = play(content, state, { red: ['fire-blade', 'enemy-1'], green: ['fire3'] });
    const healed = (id: string) => only(events, 'heal').filter((e) => e.target === id).map((e) => e.amount);
    expect(healed('red')).toEqual([Math.round(damageBy(events, 'red')[0]! * 0.75)]);
    expect(healed('green')).toEqual([Math.round(damageBy(events, 'green')[0]! * 0.25)]);
  });

  it('the Spellblade formula uses STR and INT against half of DEF and MND', () => {
    const state = scene(content, { classes: ['ninja', 'monk', 'monk', 'monk'] });
    const { events } = play(content, state, { red: ['fire-blade', 'enemy-1'] });
    expect(damageBy(events, 'red')).toEqual([spellbladeDamage(member(state, 'red'), enemy(state), ROLL, combat)]);
  });
});

it('the Heal formulas match the old game', () => {
  const fixed = testContent((c) => { for (const e of find(c.actions, 'heal1').effects) if (e.do === 'heal') e.rollMax = 1; });
  const state = scene(fixed, { classes: ['bishop', 'bishop', 'bishop', 'monk'] });
  Object.assign(member(state, 'yellow'), { hp: 1000, maxHp: 1_000_000 });
  enemy(state).str = 0;
  const { events } = play(fixed, state, { red: ['heal1', 'yellow'], blue: ['heal2', 'yellow'], green: ['heal3', 'yellow'] });
  const { level, int } = member(state, 'red');
  const by = (id: string) => only(events, 'heal').find((e) => e.source === id)!.amount;
  expect(by('red')).toBe(Math.round(1.2 * (level + int) + level));
  expect(by('blue')).toBe(Math.round(40 + 0.95 * (level + int) + 3.75 * level));
  expect(by('green')).toBe(Math.round(100 + 1.5 * (level + int) + 6 * level));
});
