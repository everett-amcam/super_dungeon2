import { describe, expect, it } from 'vitest';
import { content as real } from '../../data/index';
import { createEnemies, spawnsForWave } from '../../engine/enemies';
import { createParty, levelUpParty } from '../../engine/party';
import { characterAtLevel } from '../../engine/stats';
import type { BattleEvent } from '../../engine/types';
import { enemy, give, has, member, only, play, scene, testContent } from './helpers';

const content = testContent();
const sure = testContent((c) => { for (const e of c.enemies) if (e.ability) e.ability.chance = 1; c.support.castChance = 1; });
const byEnemy = (events: BattleEvent[], id = 'enemy-1') => only(events, 'action').filter((e) => e.actor === id);

describe('waves', () => {
  it('follow the wave table, with a boss at the end of each world', () => {
    expect(spawnsForWave(real, 1)).toEqual([{ enemy: 'rat' }]);
    expect(spawnsForWave(real, 24).map((s) => s.enemy)).toEqual(['mummy', 'thief', 'sand-worm']);
    expect(spawnsForWave(real, 6)).toEqual([{ enemy: 'kobold', elite: true }, { enemy: 'rat' }]);
    expect(spawnsForWave(real, 12)).toEqual([{ enemy: 'goblin', elite: true }, { enemy: 'goblin' }]);
    const eliteWaves = Array.from({ length: 90 }, (_, i) => i + 1).filter((w) => spawnsForWave(real, w).some((s) => s.elite));
    expect(eliteWaves).toEqual([6, 12, 21, 27, 36, 42, 51, 57, 66, 72, 81, 87]);
    expect([8, 26, 43, 53, 71, 88].map((w) => spawnsForWave(real, w).find((s) => real.enemies.find((e) => e.id === s.enemy)!.supportType)?.enemy)).toEqual(['hedge-witch', 'scorpion-priest', 'gravebinder', 'moss-druid', 'ash-viper', 'nightgaunt']);
    expect([15, 30, 45, 60, 75, 90].map((w) => spawnsForWave(real, w).map((s) => s.enemy).join())).toEqual(['white-dragon', 'blue-dragon', 'black-dragon', 'green-dragon', 'red-dragon', 'king-in-yellow']);
    expect(() => spawnsForWave(real, 91)).toThrow();
    expect(() => spawnsForWave(real, 0)).toThrow();
  });
});

describe('bosses', () => {
  const focused = structuredClone(content);
  focused.combat.bossAttacksShareTarget = true;
  it.each([[15, 2], [45, 2], [60, 3], [90, 3]])('on wave %i take %i actions: breath once, and attacks on one character when the rules say so', (wave, actions) => {
    const boss = spawnsForWave(focused, wave);
    const events = play(focused, scene(focused, { level: 90, wave, spawns: boss })).events;
    const acts = byEnemy(events);
    expect(acts).toHaveLength(actions);
    expect(acts.filter((a) => a.action === 'breath')).toHaveLength(1);
    expect(new Set(acts.filter((a) => a.action === 'attack').map((a) => a.targets[0])).size).toBe(1);
  });

  it('pick a target for each attack when the rules say so', () => {
    const spread = structuredClone(content);
    spread.combat.bossAttacksShareTarget = false;
    const targets = new Set<string>();
    for (let seed = 0; seed < 20; seed++) {
      const acts = byEnemy(play(spread, scene(spread, { level: 90, wave: 60, seed, spawns: spawnsForWave(spread, 60) })).events).filter((a) => a.action === 'attack');
      targets.add(String(new Set(acts.map((a) => a.targets[0])).size));
    }
    expect(targets).toContain('2');
  });
});

describe('casters', () => {
  it('pay MP for an orison and attack when it has run out', () => {
    let state = scene(sure, { level: 90, wave: 1, spawns: [{ enemy: 'kobold' }] });
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) { const next = play(sure, state); seen.push(...byEnemy(next.events).map((a) => a.action)); state = next.state; }
    expect(seen).toEqual(['orison', 'orison', 'attack', 'attack']);
  });

  it('lower stats before the damage, and Corruption lowers all four', () => {
    const { state } = play(sure, scene(sure, { spawns: [{ enemy: 'elder-thing' }] }));
    for (const p of state.party) expect(p.statuses).toEqual(['str', 'def', 'int', 'mnd'].map((stat) => ({ type: 'stat-down', stat, share: expect.closeTo(0.25, 10), turns: 2 })));
  });
});

describe('Elites', () => {
  it('have raised stats, two actions, and choose a target for each', () => {
    const [plain] = createEnemies(content, 45, [{ enemy: 'goblin' }]), [elite] = createEnemies(content, 45, [{ enemy: 'goblin', elite: true }]);
    expect(elite!.str).toBe(Math.round(plain!.str * 1.1));
    let split = 0;
    for (let seed = 0; seed < 30; seed++) {
      const acts = byEnemy(play(sure, scene(sure, { level: 90, wave: 40, seed, spawns: [{ enemy: 'goblin', elite: true }] })).events);
      expect(acts.map((a) => a.action).sort()).toEqual(['attack', 'heavy-hit']);
      if (acts[0]!.targets[0] !== acts[1]!.targets[0]) split++;
    }
    expect(split).toBeGreaterThan(10);
  });

  it('use their ability no more often than the data allows', () => {
    const twice = testContent((c) => { c.elite.maxAbilityUses.bruiser = 2; for (const e of c.enemies) if (e.ability) e.ability.chance = 1; });
    const acts = (c: typeof sure, base: string) => byEnemy(play(c, scene(c, { level: 90, wave: 40, spawns: [{ enemy: base, elite: true }] })).events).map((a) => a.action);
    expect(acts(twice, 'goblin')).toEqual(['heavy-hit', 'heavy-hit']);
    expect(acts(sure, 'kobold')).toEqual(['orison', 'orison']);
  });

  it('exist only for bruisers and casters', () => {
    expect(() => createEnemies(content, 5, [{ enemy: 'rat', elite: true }])).toThrow('cannot be an Elite');
  });
});

describe('Supports', () => {
  it('a healer restores 25% to the most wounded ally, and attacks when nobody else is wounded', () => {
    const state = scene(sure, { spawns: [{ enemy: 'hedge-witch' }, { enemy: 'rat' }, { enemy: 'rat' }] });
    enemy(state, 2).hp = 300_000;
    enemy(state, 3).hp = 500_000;
    const { events } = play(sure, state);
    expect(only(events, 'heal').find((e) => e.source === 'enemy-1')).toMatchObject({ target: 'enemy-2', amount: 250_000 });
    expect(byEnemy(play(sure, scene(sure, { spawns: [{ enemy: 'hedge-witch' }] })).events).map((a) => a.action)).toEqual(['attack']);
  });

  it('a poisoner and a slower reach the whole party with the spells players use', () => {
    const hits = { poison: 0, slow: 0 };
    for (let seed = 0; seed < 50; seed++) {
      const { state } = play(sure, scene(sure, { seed, spawns: [{ enemy: 'scorpion-priest' }, { enemy: 'gravebinder' }] }));
      for (const p of state.party) { if (has(p, 'poison')) hits.poison++; if (has(p, 'slow')) hits.slow++; }
    }
    expect(hits.poison / 200).toBeCloseTo(0.7, 0);
    expect(hits.slow / 200).toBeGreaterThan(0.45);
    expect(hits.slow / 200).toBeLessThan(0.75);
  });

  it('cast about half the time', () => {
    let casts = 0;
    for (let seed = 0; seed < 200; seed++) if (byEnemy(play(content, scene(content, { seed, spawns: [{ enemy: 'scorpion-priest' }] })).events)[0]!.action === 'support') casts++;
    expect(casts).toBeGreaterThan(70);
    expect(casts).toBeLessThan(130);
  });
});

describe('levelling', () => {
  it('gives one level to the living, even when poison wins the wave', () => {
    const state = scene(content);
    enemy(state).hp = 45_000;
    give(enemy(state), { type: 'poison', turns: 5, maxHpShare: 0.05 });
    member(state, 'red').hp = 0;
    const won = play(content, state).state;
    expect(won.outcome).toBe('won');
    const { party, events } = levelUpParty(content, won.party, 51);
    expect(party.map((p) => p.level)).toEqual([50, 51, 51, 51]);
    expect(events).toHaveLength(3);
    const monk = party[1]!;
    expect(monk.maxHp).toBe(characterAtLevel(content.classes.find((c) => c.id === 'monk')!, 51).maxHp);
    expect(monk.hp).toBe(won.party[1]!.hp + Math.round((monk.maxHp - won.party[1]!.maxHp) * content.run.levelUp.hpGainRestored));
  });

  it('adds none of the gain to current HP when the rules say so, and never passes the maximum', () => {
    const plain = structuredClone(content);
    plain.run.levelUp = { hpGainRestored: 0, mpGainRestored: 0 };
    const before = createParty(plain, ['monk', 'bishop', 'monk', 'monk'], 10).map((p) => ({ ...p, hp: 5, mp: 0 }));
    expect(levelUpParty(plain, before, 11).party.map((p) => [p.hp, p.mp])).toEqual(before.map(() => [5, 0]));
    const full = createParty(content, ['monk', 'bishop', 'monk', 'monk'], 10);
    for (const p of levelUpParty(content, full, 11).party) { expect(p.hp).toBeLessThanOrEqual(p.maxHp); expect(p.mp).toBeLessThanOrEqual(p.maxMp); }
  });
});
