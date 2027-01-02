import { describe, expect, it } from 'vitest';
import { choicesFor, startBattle } from '../../engine/battle';
import { find } from '../../engine/content';
import { magicDamage, physicalDamage } from '../../engine/damage';
import { levelUpParty, restoreParty } from '../../engine/party';
import type { BattleState } from '../../engine/types';
import { damageBy, enemy, give, has, member, only, play, ROLL, scene, testContent, turnOrder } from './helpers';

const content = testContent();
const { combat } = content;
const attackOf = (s: BattleState, id: string, n = 1) => physicalDamage(member(s, id), enemy(s, n), ROLL, combat);
const spellOf = (s: BattleState, id: string, tier: number) => magicDamage(member(s, id), enemy(s), combat.spellTierPower[String(tier)]!, ROLL, combat);
/** Enemies that barely scratch, so only the party changes the numbers. */
const calm = (classes: string[], more = {}) => { const s = scene(content, { classes, ...more }); for (const e of s.enemies) { e.str = 0; e.level = 0; } return s; };

describe('Paladin', () => {
  it('Challenge draws attacks and heavy hits at once and in later rounds', () => {
    const tied = testContent();
    for (let seed = 0; seed < 25; seed++) {
      let state = scene(tied, { classes: ['paladin', 'monk', 'monk', 'monk'], spawns: [{ enemy: 'goblin' }, { enemy: 'rat' }], seed });
      let result = play(tied, state, { red: ['challenge', 'enemy-1'] });
      for (let round = 0; round < 3; round++) {
        for (const e of only(result.events, 'damage')) if (e.source === 'enemy-1') expect(e.target).toBe('red');
        state = result.state;
        for (const p of state.party) p.hp = p.maxHp;
        result = play(tied, state);
      }
    }
  });

  it('holds one Challenge at a time, and it ends with the target', () => {
    const state = calm(['paladin', 'monk', 'monk', 'monk'], { spawns: [{ enemy: 'rat' }, { enemy: 'rat' }] });
    member(state, 'red').challenge = 'enemy-1';
    const moved = play(content, state, { red: ['challenge', 'enemy-2'] }).state;
    expect(member(moved, 'red').challenge).toBe('enemy-2');
    enemy(moved, 2).hp = 1;
    const ended = play(content, moved, { red: ['attack', 'enemy-2'] });
    expect(member(ended.state, 'red').challenge).toBeNull();
    expect(only(ended.events, 'challenge')).toEqual([{ type: 'challenge', actor: 'red', target: null }]);
  });

  it('a second Paladin takes over a Challenge on the same enemy', () => {
    const state = calm(['paladin', 'paladin', 'monk', 'monk']);
    member(state, 'red').challenge = 'enemy-1';
    const { state: after } = play(content, state, { blue: ['challenge', 'enemy-1'] });
    expect([member(after, 'red').challenge, member(after, 'blue').challenge]).toEqual([null, 'enemy-1']);
  });

  it('a Challenge on a boss lasts the whole fight unless the rules limit it, and then only on bosses', () => {
    const idle: Record<string, [string]> = { blue: ['zen'], green: ['zen'], yellow: ['zen'] };
    const fight = (c: typeof content, spawn: string, rounds: number) => {
      let state = scene(c, { classes: ['paladin', 'monk', 'monk', 'monk'], wave: 15, spawns: [{ enemy: spawn }] });
      for (const e of state.enemies) e.str = 0;
      state = play(c, state, { red: ['challenge', 'enemy-1'], ...idle }).state;
      for (let i = 1; i < rounds; i++) state = play(c, state, { red: ['guard'], ...idle }).state;
      return state;
    };
    expect(member(fight(content, 'white-dragon', 4), 'red').challenge).toBe('enemy-1');
    const limited = testContent((c) => { c.combat.challenge.bossRounds = 2; c.combat.challenge.bossRepeat = false; });
    expect(member(fight(limited, 'white-dragon', 1), 'red').challenge).toBe('enemy-1');
    const after = fight(limited, 'white-dragon', 2);
    expect(member(after, 'red').challenge).toBeNull();
    expect(choicesFor(limited, after, 'red').some((c) => c.ability.id === 'challenge')).toBe(false);
    const again = testContent((c) => { c.combat.challenge.bossRounds = 2; });
    expect(choicesFor(again, fight(again, 'white-dragon', 2), 'red').some((c) => c.ability.id === 'challenge')).toBe(true);
    expect(member(fight(limited, 'goblin', 4), 'red').challenge).toBe('enemy-1');
  });

  it('an Aura costs the turn, then stays up for free and into the next wave, until the Tavern', () => {
    const state = calm(['paladin', 'monk', 'monk', 'monk'], { enemyHp: 1 });
    const { state: after, events } = play(content, state, { red: ['justice'], blue: ['zen'], green: ['zen'] });
    expect(damageBy(events, 'red')).toEqual([]);
    expect(member(after, 'red').aura).toBe('justice');
    const next = startBattle(content, levelUpParty(content, after.party, 51).party, 51, after.rng);
    expect(member(next, 'red').aura).toBe('justice');
    expect(choicesFor(content, next, 'red').map((c) => c.ability.id)).not.toContain('justice');
    expect(restoreParty(next.party)[0]).toMatchObject({ aura: null, gauge: 0 });
  });

  it('Protection covers the whole party, different Auras stack and duplicates do not', () => {
    const always = testContent((c) => { for (const e of c.enemies) if (e.ability) e.ability.chance = 1; });
    const hit = (auras: (string | null)[]) => {
      const state = scene(always, { classes: ['paladin', 'paladin', 'monk', 'monk'], spawns: [{ enemy: 'kobold' }] });
      auras.forEach((aura, i) => { state.party[i]!.aura = aura; });
      return { state, damage: damageBy(play(always, state).events, 'enemy-1', 'green')[0]! };
    };
    const plain = hit([null, null]);
    expect(hit(['protection', 'protection']).damage).toBe(hit(['protection', null]).damage);
    expect(hit(['protection', null]).damage).toBe(Math.round(plain.damage * 0.9));
    const wise = { ...member(plain.state, 'green'), mnd: Math.round(member(plain.state, 'green').mnd * 1.1) };
    expect(hit(['protection', 'wisdom']).damage).toBe(Math.round(magicDamage(enemy(plain.state), wise, combat.orisonPower, ROLL, combat) * 0.9));
  });
});

describe('limit gauge', () => {
  it('gains half a point per 1% of maximum HP lost', () => {
    const state = scene(content);
    const { state: after, events } = play(content, state);
    const [hit] = only(events, 'damage').filter((e) => e.source === 'enemy-1');
    const target = member(after, hit!.target);
    expect(target.gauge).toBeCloseTo((hit!.amount / target.maxHp) * 50, 10);
  });

  it('gives a kill 2 to the killer and 1 to the others who are alive', () => {
    const state = calm(['barbarian', 'monk', 'monk', 'monk'], { spawns: [{ enemy: 'rat' }, { enemy: 'rat' }] });
    enemy(state, 1).hp = 1;
    member(state, 'yellow').hp = 0;
    const { events } = play(content, state, { blue: ['zen'], green: ['attack', 'enemy-2'] });
    const kill = events.findIndex((e) => e.type === 'ko');
    expect(events.slice(kill + 1, kill + 4)).toMatchObject([{ target: 'red' }, { target: 'blue' }, { target: 'green' }].map((e) => ({ type: 'gauge', ...e })));
    const gained = (id: string) => { const all = only(events, 'gauge').filter((e) => e.target === id); const i = all.findIndex((e) => events.indexOf(e) > kill); return all[i]!.gauge - (all[i - 1]?.gauge ?? 0); };
    expect(['red', 'blue', 'green'].map((id) => Math.round(gained(id)))).toEqual([2, 1, 1]);
  });

  it('swaps Attack for the Special when full, and empties before the Special pays out', () => {
    const state = calm(['ninja', 'monk', 'monk', 'monk'], { spawns: [{ enemy: 'rat' }, { enemy: 'rat' }] });
    member(state, 'red').gauge = 100;
    enemy(state, 1).hp = 1;
    const ids = choicesFor(content, state, 'red').map((c) => c.ability.id);
    expect(ids).toContain('night-slash');
    expect(ids).not.toContain('attack');
    expect(choicesFor(content, state, 'blue').map((c) => c.ability.id)).not.toContain('nirvana-fist');
    const { events } = play(content, state, { red: ['night-slash'] });
    expect(only(events, 'gauge').filter((e) => e.target === 'red').slice(0, 2).map((e) => e.gauge)).toEqual([0, 2]);
  });
});

describe('Specials', () => {
  /** Red uses the Special of its class. */
  const special = (classId: string, set: (s: BattleState) => void = () => {}, spawns = [{ enemy: 'rat' }, { enemy: 'rat' }]) => {
    const state = calm([classId, 'monk', 'bishop', 'sorceress'], { spawns });
    member(state, 'red').gauge = 100;
    set(state);
    return { before: state, ...play(content, state) };
  };

  it('Bloodfury: 11 hits at x0.8 that heal for the damage dealt', () => {
    const { before, events } = special('barbarian', (s) => { Object.assign(member(s, 'red'), { maxHp: 1e6, hp: 1 }); });
    const hit = Math.round(attackOf(before, 'red') * 0.8);
    expect(damageBy(events, 'red')).toEqual(Array(11).fill(hit));
    expect(only(events, 'heal').filter((e) => e.target === 'red').map((e) => e.amount)).toEqual(Array(11).fill(hit));
  });

  it('Meteor Storm: 7 hits of tier 3 magic at x2.5 that lower every stat', () => {
    const { before, events, state } = special('sorceress', undefined, [{ enemy: 'rat' }]);
    expect(damageBy(events, 'red')).toHaveLength(7);
    expect(damageBy(events, 'red')[0]).toBe(Math.round(spellOf(before, 'red', 3) * 2.5));
    expect(enemy(state).statuses.map((s) => s.type === 'stat-down' && s.stat).sort()).toEqual(['def', 'int', 'mnd', 'str']);
  });

  it('Angelic Chorus: everyone to full HP and MP, KO or not', () => {
    const { before, events } = special('bishop', (s) => { member(s, 'blue').hp = 0; member(s, 'yellow').hp = 5; member(s, 'yellow').mp = 0; });
    const healed = only(events, 'heal').filter((e) => e.source === 'red');
    expect(healed.map((e) => [e.target, e.revived])).toEqual([['blue', true], ['yellow', false]]);
    expect(only(events, 'mp').find((e) => e.target === 'yellow')).toMatchObject({ mp: member(before, 'yellow').maxMp });
  });

  it("Battle Cry: Empower 3 and Fury for the living, and a heal of the caster's maximum HP", () => {
    const { before, events, state } = special('valkyrie', (s) => { member(s, 'blue').hp = 10; member(s, 'yellow').hp = 0; });
    expect(only(events, 'heal').find((e) => e.target === 'blue')?.amount).toBe(member(before, 'red').maxHp);
    for (const id of ['red', 'blue', 'green']) expect(member(state, id).statuses).toEqual([{ type: 'empower', rank: 3, turns: 3 }, { type: 'fury', turns: 3 }]);
    expect(member(state, 'yellow').hp).toBe(0);
  });

  it('Night Slash: x7 on every enemy, and certain poison', () => {
    const { before, events, state } = special('ninja');
    expect(damageBy(events, 'red')).toEqual([1, 2].map((n) => attackOf(before, 'red', n) * 7));
    expect(state.enemies.every((e) => has(e, 'poison'))).toBe(true);
  });

  it('Elemental Fury: Hydro at x1.5, then Fire, Frost and Shock, on every enemy', () => {
    const { before, events, state } = special('shaman');
    expect(damageBy(events, 'red', 'enemy-1')).toHaveLength(4);
    expect(damageBy(events, 'red', 'enemy-2')).toHaveLength(4);
    expect(damageBy(events, 'red')[0]).toBe(Math.round(spellOf(before, 'red', 3) * 1.5));
    expect(enemy(state).statuses).toHaveLength(4);
  });

  it('Nirvana Fist: a full heal and every blessing, then one hit at x3 with its own Empower', () => {
    const { before, events, state } = special('monk', (s) => { member(s, 'red').hp = 1; });
    expect(damageBy(events, 'red')).toEqual([attackOf(before, 'red') * 3 * combat.empowerMultiplier[2]]);
    expect(only(events, 'heal')[0]).toMatchObject({ target: 'red', hp: member(before, 'red').maxHp });
    expect(member(state, 'red').statuses.map((s) => s.type)).toEqual(['empower', 'fury', 'lifelink']);
  });

  it('Phoenix Form: a full heal and an attack at once, and it revives the KO at the end of the round', () => {
    const { events, state } = special('sylvan', (s) => { member(s, 'red').hp = 1; give(member(s, 'red'), { type: 'slow', turns: 3 }); member(s, 'yellow').hp = 0; });
    expect(['wing-attack', 'phoenix-fire']).toContain(only(events, 'action').filter((e) => e.actor === 'red')[1]?.action);
    expect(member(state, 'yellow').hp).toBe(1);
    expect(member(state, 'red')).toMatchObject({ form: { id: 'phoenix', actionsLeft: 2 }, statuses: [] });
  });

  it('Chivalrous Code: its share of the gauge to each living ally, up to 100', () => {
    const { events } = special('paladin', (s) => { member(s, 'blue').gauge = 70; member(s, 'yellow').hp = 0; });
    const first = (id: string) => only(events, 'gauge').find((e) => e.target === id)?.gauge;
    expect([first('red'), first('blue'), first('green'), first('yellow')]).toEqual([0, 100, 50, undefined]);
  });
});

describe('Sylvan forms', () => {
  it('last 3 actions with the Shift turn, and Feral makes the later ones', () => {
    let state = calm(['sylvan', 'monk', 'monk', 'monk']);
    let result = play(content, state, { red: ['bear'] });
    const moves = only(result.events, 'action').filter((e) => e.actor === 'red').map((e) => e.action);
    expect(moves[0]).toBe('bear');
    let rounds = 1;
    while (member(result.state, 'red').form) {
      state = result.state;
      expect(choicesFor(content, state, 'red').map((c) => c.ability.id)).toEqual(['feral', 'unicorn', 'cobra']);
      result = play(content, state);
      moves.push(...only(result.events, 'action').filter((e) => e.actor === 'red').map((e) => e.action));
      rounds++;
    }
    expect(rounds).toBe(3);
    expect(moves.slice(1).every((m) => m === 'bite' || m === 'maul')).toBe(true);
    expect(moves).toHaveLength(4);
  });

  const offered = (state: Parameters<typeof choicesFor>[1]) => choicesFor(content, state, 'red').map((c) => c.ability.id);

  it('Feral is only offered in a form, and Attack only out of one', () => {
    const state = calm(['sylvan', 'monk', 'monk', 'monk']);
    expect(offered(state)).toEqual(['attack', 'bear', 'unicorn', 'cobra']);
    expect(() => play(content, state, { red: ['feral'] })).toThrow();
    member(state, 'red').form = { id: 'cobra', actionsLeft: 1 };
    expect(offered(state)).toEqual(['feral', 'bear', 'unicorn']);
  });

  it('a Shift from one form to another acts at once and starts a new count', () => {
    const state = calm(['sylvan', 'monk', 'monk', 'monk']);
    member(state, 'red').form = { id: 'bear', actionsLeft: 1 };
    const { state: after, events } = play(content, state, { red: ['cobra'] });
    expect(only(events, 'action').filter((e) => e.actor === 'red').map((e) => e.action)).toEqual(['cobra', expect.stringMatching(/^(fang|acid-spray)$/)]);
    expect(member(after, 'red').form).toEqual({ id: 'cobra', actionsLeft: 2 });
  });

  it('a full gauge adds the Special in a form and replaces nothing', () => {
    const state = calm(['sylvan', 'monk', 'monk', 'monk']);
    Object.assign(member(state, 'red'), { gauge: 100, form: { id: 'bear', actionsLeft: 2 } });
    expect(offered(state).sort()).toEqual(['cobra', 'feral', 'phoenix-form', 'unicorn']);
    const after = play(content, state, { red: ['phoenix-form'] }).state;
    expect(member(after, 'red').form).toEqual({ id: 'phoenix', actionsLeft: 2 });
    expect(offered(after)).toEqual(['feral', 'bear', 'unicorn', 'cobra']);
  });

  it('Shift clears poison, Slow and stat drops but keeps buffs', () => {
    const state = calm(['sylvan', 'monk', 'monk', 'monk']);
    give(member(state, 'red'), { type: 'poison', turns: 3, maxHpShare: 0.05 }, { type: 'stat-down', stat: 'str', share: 0.2, turns: 3 }, { type: 'fury', turns: 3 });
    expect(member(play(content, state, { red: ['bear'] }).state, 'red').statuses.map((s) => s.type)).toEqual(['fury']);
  });

  it('Bear deals x1.25 and takes x0.75', () => {
    const bitten = testContent((c) => { find(c.forms, 'bear').moves = [{ move: 'bite', chance: 1 }]; });
    const state = scene(bitten, { classes: ['sylvan', 'monk', 'monk', 'monk'], wave: 15, spawns: [{ enemy: 'white-dragon' }] });
    enemy(state).str = 0;
    member(state, 'red').form = { id: 'bear', actionsLeft: 2 };
    const { events } = play(bitten, state);
    expect(damageBy(events, 'red')).toEqual([Math.round(attackOf(state, 'red') * 1.3 * 1.25)]);
    expect(only(events, 'damage').find((e) => e.target === 'red' && e.kind === 'breath')?.amount).toBe(Math.round(member(state, 'red').maxHp * 0.25 * 0.75));
  });

  it("Cobra's later turns are always first, and its Shift is not", () => {
    const tied = testContent((c) => { c.combat.speedRoll = 1; });
    const first = play(tied, scene(tied, { classes: ['sylvan', 'monk', 'monk', 'monk'] }), { red: ['cobra'] });
    expect(turnOrder(first.events)[0]).toBe('enemy-1 attack');
    expect(turnOrder(play(tied, first.state).events)[0]).toMatch(/^red (fang|acid-spray)$/);
  });

  it('Unicorn strengthens Heal prayers on everyone else, and Revivify revives', () => {
    const revives = testContent((c) => {
      find(c.forms, 'unicorn').moves = [{ move: 'revivify', chance: 1 }];
      for (const e of find(c.actions, 'heal1').effects) if (e.do === 'heal') e.rollMax = 1;
    });
    const state = scene(revives, { classes: ['sylvan', 'bishop', 'bishop', 'monk'] });
    enemy(state).str = 0;
    member(state, 'red').form = { id: 'unicorn', actionsLeft: 2 };
    for (const id of ['red', 'green']) Object.assign(member(state, id), { maxHp: 1e6, hp: 1000 });
    member(state, 'yellow').hp = 0;
    const { state: after, events } = play(revives, state, { blue: ['heal1', 'green'], green: ['heal1', 'red'] });
    const { level, int } = member(state, 'blue'), plain = 1.2 * (level + int) + level;
    const by = (id: string) => only(events, 'heal').find((e) => e.source === id)?.amount;
    expect(by('blue')).toBe(Math.round(plain * 1.25));
    expect(by('green')).toBe(Math.round(plain));
    expect(member(after, 'yellow').hp).toBe(Math.round(member(state, 'yellow').maxHp * 0.1));
  });
});

describe('other class abilities', () => {
  it('Rally restores 10% HP and 10% MP, between 5 and 75', () => {
    const state = calm(['valkyrie', 'sorceress', 'ninja', 'monk']);
    for (const p of state.party) { p.hp = 100; p.mp = 0; }
    member(state, 'green').maxMp = 20;
    const { events } = play(content, state, { red: ['rally'] });
    const mp = (id: string) => only(events, 'mp').find((e) => e.target === id)?.change;
    expect([mp('blue'), mp('green'), mp('yellow')]).toEqual([75, 5, undefined]);
    expect(only(events, 'heal').find((e) => e.target === 'yellow')?.amount).toBe(Math.round(member(state, 'yellow').maxHp * 0.1));
  });

  it('Restore always ends the oldest condition, Restore 2 ends all of them, and neither touches buffs', () => {
    const poison = { type: 'poison', turns: 4, maxHpShare: 0.05 } as const, slow = { type: 'slow', turns: 4 } as const;
    const weak = { type: 'stat-down', stat: 'str', share: 0.2, turns: 3 } as const, fury = { type: 'fury', turns: 4 } as const;
    const left = (spell: string, conditions: Parameters<typeof give>[1][], seed: number) => {
      const state = calm(['bishop', 'monk', 'monk', 'monk'], { seed });
      give(member(state, 'blue'), ...structuredClone(conditions));
      return member(play(content, state, { red: [spell, 'blue'] }).state, 'blue').statuses.map((s) => s.type);
    };
    for (let seed = 0; seed < 20; seed++) {
      expect(left('restore', [fury, poison, slow, weak], seed)).toEqual(['fury', 'slow', 'stat-down']);
      expect(left('restore', [weak, slow, poison, fury], seed)).toEqual(['slow', 'poison', 'fury']);
      expect(left('restore2', [fury, poison, slow, weak], seed)).toEqual(['fury']);
    }
  });

  it('Miracle revives to full with every blessing', () => {
    const state = calm(['bishop', 'monk', 'monk', 'monk'], { level: 70 });
    member(state, 'blue').hp = 0;
    const after = member(play(content, state, { red: ['miracle', 'blue'] }).state, 'blue');
    expect(after.hp).toBeGreaterThan(after.maxHp - 20);
    expect(after.statuses.map((s) => s.type)).toEqual(['empower', 'fury', 'lifelink']);
  });

  it('Zen heals 17%, Kick hits everyone and Omni lowers every stat', () => {
    const state = calm(['monk', 'monk', 'sorceress', 'bishop'], { level: 70, spawns: [{ enemy: 'rat' }, { enemy: 'rat' }] });
    member(state, 'red').hp = 100;
    const { state: after, events } = play(content, state, { red: ['zen'], blue: ['kick'], green: ['omni'] });
    expect(only(events, 'heal').find((e) => e.source === 'red')?.amount).toBe(Math.round(member(state, 'red').maxHp * 0.17));
    expect(damageBy(events, 'blue')).toHaveLength(2);
    expect(enemy(after, 2).statuses).toHaveLength(4);
  });
});
