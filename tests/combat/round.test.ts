import { describe, expect, it } from 'vitest';
import { choicesFor, commandError, resolveRound } from '../../engine/battle';
import { find } from '../../engine/content';
import { damageBy, enemy, give, has, member, only, play, scene, testContent, turnOrder } from './helpers';

const content = testContent();
const slow = { type: 'slow', turns: 5 } as const;

describe('turn order', () => {
  it('runs Specials, always-first, breath, normal, always-last, then slowed', () => {
    const state = scene(content, { classes: ['barbarian', 'monk', 'monk', 'sorceress'], wave: 15, spawns: [{ enemy: 'white-dragon' }] });
    member(state, 'red').gauge = 100;
    give(member(state, 'yellow'), slow);
    enemy(state).str = 1;
    const order = turnOrder(play(content, state, { blue: ['focus', 'enemy-1'], green: ['rapid'] }).events);
    expect(order).toEqual(['red bloodfury', 'green rapid', 'enemy-1 breath', 'enemy-1 attack', 'blue focus', 'yellow attack']);
  });

  it('gives ties to enemies', () => {
    const tied = testContent((c) => { c.combat.speedRoll = 1; });
    for (let seed = 0; seed < 10; seed++) expect(turnOrder(play(tied, scene(tied, { seed })).events)[0]).toBe('enemy-1 attack');
  });

  it('lets a random speed roll decide inside a tier', () => {
    const firsts = new Set(Array.from({ length: 60 }, (_, seed) => turnOrder(play(content, scene(content, { seed })).events)[0]));
    expect(firsts.size).toBe(5);
  });

  it('keeps the normal order among slowed actors, and never slows a Special', () => {
    const state = scene(content, { classes: ['barbarian', 'monk', 'monk', 'sorceress'], wave: 15, spawns: [{ enemy: 'white-dragon' }] });
    for (const id of ['red', 'blue', 'green']) give(member(state, id), slow);
    give(enemy(state), slow);
    enemy(state).str = 1;
    member(state, 'red').gauge = 100;
    const order = turnOrder(play(content, state, { blue: ['focus', 'enemy-1'], green: ['rapid'] }).events);
    // The dragon's breath comes late, but it still happens.
    expect(order).toEqual(['red bloodfury', 'yellow attack', 'green rapid', 'enemy-1 breath', 'enemy-1 attack', 'blue focus']);
  });

  it('moves an action that is already waiting when Slow lands', () => {
    const early = testContent((c) => {
      const spell = find(c.actions, 'slow'); spell.priority = 'always-first';
      for (const e of spell.effects) if (e.do === 'slow') e.chance = 1;
      c.combat.speedRoll = 1;
    });
    const order = turnOrder(play(early, scene(early, { classes: ['barbarian', 'monk', 'bishop', 'sorceress'] }), { blue: ['focus', 'enemy-1'], yellow: ['slow'] }).events);
    expect(order[0]).toBe('yellow slow');
    expect(order.at(-1)).toBe('enemy-1 attack');
  });
});

describe('commands', () => {
  it('needs exactly one legal command from everyone who is waiting', () => {
    const state = scene(content);
    const attack = (actor: string) => ({ actor, ability: 'attack', target: 'enemy-1' });
    const all = ['red', 'blue', 'green', 'yellow'].map(attack);
    expect(() => resolveRound(content, state, all.slice(1))).toThrow('exactly one command');
    expect(() => resolveRound(content, state, [...all.slice(1), attack('blue')])).toThrow('exactly one command');
    expect(() => resolveRound(content, state, [...all, attack('enemy-1')])).toThrow();
    expect(() => resolveRound(content, state, all)).not.toThrow();
  });

  it('rejects what the character has not learned, cannot pay for or cannot target', () => {
    const state = scene(content, { classes: ['sorceress', 'monk', 'bishop', 'paladin'], level: 10 });
    const wrong = (actor: string, ability: string, target?: string) => commandError(content, state, { actor, ability, ...(target && { target }) });
    expect(wrong('red', 'fire2')).toBeUndefined();
    expect(wrong('red', 'fire3')).toBeDefined();
    expect(wrong('red', 'rage', 'enemy-1')).toBeDefined();
    expect(wrong('red', 'attack', 'blue')).toBeDefined();
    expect(wrong('red', 'attack')).toBeDefined();
    expect(wrong('red', 'fire2', 'enemy-1')).toBeDefined();
    expect(wrong('green', 'heal1', 'red')).toBeUndefined();
    member(state, 'red').hp = 0;
    member(state, 'green').mp = 4;
    expect(wrong('red', 'attack', 'enemy-1')).toBeDefined();
    expect(wrong('green', 'heal1', 'blue')).toBeDefined();
  });

  it('gives the same result whatever order the commands arrive in', () => {
    const state = scene(content);
    const commands = ['red', 'blue', 'green', 'yellow'].map((actor) => ({ actor, ability: 'attack', target: 'enemy-1' }));
    expect(resolveRound(content, state, [...commands].reverse())).toEqual(resolveRound(content, state, commands));
  });

  it('does not change the state it is given', () => {
    const state = scene(content), before = structuredClone(state);
    play(content, state, { green: ['empower2', 'red'] });
    expect(state).toEqual(before);
  });

  it('refuses to continue a finished battle', () => {
    const won = play(content, scene(content, { enemyHp: 1 })).state;
    expect(won.outcome).toBe('won');
    expect(choicesFor(content, won, 'red')).toEqual([]);
    expect(() => resolveRound(content, won, [])).toThrow('over');
  });
});

describe('a target that is gone when the action comes up', () => {
  // Rolls are tied, so the party acts in order after the enemies.
  const tied = testContent((c) => { c.combat.speedRoll = 1; });

  it('attacks move to another living enemy', () => {
    const state = scene(tied, { spawns: [{ enemy: 'rat' }, { enemy: 'rat' }] });
    enemy(state, 1).hp = 1;
    const { events } = play(tied, state);
    expect(damageBy(events, 'red', 'enemy-1')).toHaveLength(1);
    expect(damageBy(events, 'blue', 'enemy-2')).toHaveLength(1);
  });

  it('prayers move to another living ally, and enemies never hit each other', () => {
    const state = scene(tied, { spawns: [{ enemy: 'goblin' }, { enemy: 'goblin' }, { enemy: 'goblin' }] });
    member(state, 'yellow').hp = 1;
    member(state, 'yellow').def = 0;
    const seen = { moved: 0, enemyHits: 0 };
    for (let seed = 1; seed < 40; seed++) {
      const { events } = play(tied, { ...state, rng: [seed, 2, 3, 4] }, { green: ['empower1', 'yellow'] });
      for (const e of only(events, 'damage')) if (e.source?.startsWith('enemy')) { seen.enemyHits++; expect(e.target).not.toMatch(/^enemy/); }
      if (!only(events, 'ko').some((e) => e.target === 'yellow')) continue;
      const cast = only(events, 'action').find((e) => e.actor === 'green');
      if (cast) { seen.moved++; expect(['red', 'blue']).toContain(cast.targets[0]); }
    }
    expect(seen.moved).toBeGreaterThan(5);
    expect(seen.enemyHits).toBeGreaterThan(50);
  });

  it('a second Revive on the same ally is lost, and the MP with it', () => {
    const state = scene(tied, { classes: ['bishop', 'bishop', 'barbarian', 'barbarian'] });
    member(state, 'green').hp = 0;
    const { state: after, events } = play(tied, state, { red: ['revive', 'green'], blue: ['revive', 'green'] });
    expect(member(after, 'green').hp).toBe(Math.round(member(after, 'green').maxHp * 0.25));
    expect(only(events, 'action-lost')).toEqual([{ type: 'action-lost', actor: 'blue', name: 'Revive', reason: 'no-target' }]);
    expect(member(after, 'blue').mp).toBe(member(state, 'blue').mp - 15);
  });
});

describe('statuses over time', () => {
  it('a 4-turn buff covers the round it is cast and 4 more', () => {
    let state = play(content, scene(content, { classes: ['bishop', 'monk', 'monk', 'monk'] }), { red: ['fury', 'blue'] }).state;
    let rounds = 1;
    while (has(member(state, 'blue'), 'fury')) { state = play(content, state).state; rounds++; }
    expect(rounds).toBe(5);
  });

  it('poison hurts 5 times for 5% of maximum HP, bosses included, and does not stack', () => {
    let state = scene(content, { wave: 15, spawns: [{ enemy: 'white-dragon' }] });
    enemy(state).str = 1;
    give(enemy(state), { type: 'poison', turns: 5, maxHpShare: 0.05 });
    const ticks: number[] = [];
    for (let i = 0; i < 8; i++) {
      for (const p of state.party) p.hp = p.maxHp;
      const next = play(content, state);
      ticks.push(...only(next.events, 'damage').filter((e) => e.kind === 'poison').map((e) => e.amount));
      state = next.state;
    }
    expect(ticks).toEqual(Array(5).fill(50_000));

    const sure = testContent((c) => { for (const e of find(c.actions, 'poison').effects) if (e.do === 'poison') e.chance = 1; });
    const poisoned = scene(sure);
    give(enemy(poisoned), { type: 'poison', turns: 2, maxHpShare: 0.05 });
    const again = play(sure, poisoned, { yellow: ['poison'] });
    expect(only(again.events, 'resisted')).toHaveLength(1);
    expect(enemy(again.state).statuses).toEqual([{ type: 'poison', turns: 1, maxHpShare: 0.05 }]);
  });

  it('Empower refreshes at the same rank, upgrades at a higher one and refuses a lower one', () => {
    const cast = (rank: number, spell: string) => {
      const state = scene(content);
      give(member(state, 'red'), { type: 'empower', rank, turns: 1 });
      return member(play(content, state, { green: [spell, 'red'] }).state, 'red').statuses;
    };
    expect(cast(2, 'empower2')).toEqual([{ type: 'empower', rank: 2, turns: 3 }]);
    expect(cast(1, 'empower2')).toEqual([{ type: 'empower', rank: 2, turns: 3 }]);
    expect(cast(2, 'empower1')).toEqual([{ type: 'empower', rank: 2, turns: 0 }]);
  });

  it('winning skips the countdown', () => {
    const state = scene(content, { enemyHp: 1 });
    give(member(state, 'red'), { type: 'fury', turns: 2 });
    expect(member(play(content, state).state, 'red').statuses).toEqual([{ type: 'fury', turns: 2 }]);
  });
});

describe('how a battle ends', () => {
  it('poison can win it, with no kill credit', () => {
    const state = scene(content);
    enemy(state).maxHp = 10_000_000;
    enemy(state).hp = 400_000;
    give(enemy(state), { type: 'poison', turns: 5, maxHpShare: 0.05 });
    const { state: after, events } = play(content, state);
    expect(after.outcome).toBe('won');
    expect(only(events, 'ko')).toEqual([{ type: 'ko', target: 'enemy-1', by: null }]);
    const hurt = only(events, 'damage').filter((e) => e.source === 'enemy-1').map((e) => e.target);
    for (const p of after.party) if (!hurt.includes(p.id)) expect(p.gauge).toBe(0);
  });

  it('both sides falling together is a loss', () => {
    const state = scene(content);
    for (const actor of [...state.party, ...state.enemies]) { actor.maxHp = 10_000_000; actor.hp = 400_000; give(actor, { type: 'poison', turns: 5, maxHpShare: 0.05 }); }
    const { state: after, events } = play(content, state);
    expect(after.outcome).toBe('lost');
    expect(only(events, 'battle-end')).toEqual([{ type: 'battle-end', outcome: 'lost' }]);
  });

  it('a KO clears statuses, gauge, stance, form, Aura and Challenge', () => {
    const state = scene(content, { classes: ['paladin', 'paladin', 'paladin', 'paladin'] });
    for (const p of state.party) { p.hp = 1; p.gauge = 50; p.aura = 'life'; give(p, { type: 'fury', turns: 3 }); }
    member(state, 'red').challenge = 'enemy-1';
    const { state: after, events } = play(content, state, { red: ['guard'] });
    // The Challenge draws the hit to Red.
    expect(only(events, 'ko')[0]?.target).toBe('red');
    expect(member(after, 'red')).toMatchObject({ hp: 0, gauge: 0, aura: null, challenge: null, form: null, stance: null, statuses: [] });
  });
});
