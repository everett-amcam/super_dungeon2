import { describe, expect, it } from 'vitest';
import { content as real } from '../../data/index';
import { choicesFor } from '../../engine/battle';
import { find, roundClean } from '../../engine/content';
import { emptyEquipment, gearBonuses, kitOf, skillsFrom, type Equipment } from '../../engine/gear';
import { refit } from '../../engine/party';
import type { BattleState, PartyMember } from '../../engine/types';
import { damageBy, enemy, give, has, member, only, play, ROLL, scene, testContent, turnOrder, type Scene } from './helpers';

const content = testContent();
const gear = (worn: Partial<Equipment>): Equipment => ({ ...emptyEquipment(), ...worn });

/** Red is an Adventurer dressed in this, at full HP and MP. Everyone else has nothing on. */
function dressed(worn: Partial<Equipment>, more: Scene = {}): BattleState {
  const state = scene(content, { classes: ['adventurer', 'monk', 'bishop', 'sorceress'], ...more });
  const e = gear(worn), at = state.party.findIndex((p) => p.id === 'red');
  const fitted = refit(content, state.party[at]!, gearBonuses(content, e, 'adventurer'), state.wave, kitOf(content, e, 'adventurer'));
  state.party[at] = { ...fitted, hp: fitted.maxHp, mp: fitted.maxMp };
  return state;
}
const red = (s: BattleState): PartyMember => member(s, 'red');
/** The physical formula by hand. */
const blow = (s: BattleState, times: number, { power = red(s).str, def = enemy(s).def } = {}): number =>
  roundClean(Math.round((red(s).level + power) * ROLL - (enemy(s).level + def)) * times);
const use = (s: BattleState, skill: string, target = 'enemy-1') => play(content, s, { red: [skill, target] });
const hits = (r: ReturnType<typeof use>): number[] => damageBy(r.events, 'red');
const drops = (r: ReturnType<typeof use>): string[] => enemy(r.state).statuses.flatMap((s) => (s.type === 'stat-down' ? [s.stat] : []));

describe('gear decides the Skills', () => {
  it.each([
    [{ mainHand: 'cudgel' }, ['bonk']], [{ mainHand: 'dagger' }, ['exploit']], [{ mainHand: 'scorpion-claws' }, ['shred']],
    [{ mainHand: 'shortsword' }, ['wound']], [{ mainHand: 'dune-greatsword' }, ['cleave']], [{ mainHand: 'long-spear' }, ['skewer']],
    [{ mainHand: 'woodaxe' }, ['smash']], [{ mainHand: 'quarterstaff' }, ['steam-jet']], [{ offHand: 'buckler' }, ['shield-slam']],
    [{ mainHand: 'dagger', offHand: 'shortsword' }, ['exploit', 'flurry']], [{ mainHand: 'dagger', offHand: 'rat-bone-charm' }, ['exploit', 'vampire']],
    [{ offHand: 'rat-bone-charm' }, []], [{ armor: 'linen-robe' }, ['cure']], [{ armor: 'leather-jerkin' }, ['second-wind']], [{ armor: 'chainmail' }, ['brace']],
    [{ head: 'copper-circlet' }, ['winter-wind']], [{ head: 'wool-hood' }, ['ambush']], [{ head: 'white-scale-helm' }, ['headbutt']],
    [{ mainHand: 'quarterstaff', head: 'copper-circlet' }, ['steam-jet', 'winter-wind', 'thunderfury']], [{}, []],
  ] as [Partial<Equipment>, string[]][])('%j', (worn, skills) => { expect(skillsFrom(content, gear(worn))).toEqual(skills); });

  it('every item grants a Skill, alone or with a one-handed weapon', () => {
    for (const i of real.items) expect(skillsFrom(real, gear({ ...(i.slot === 'offHand' && { mainHand: 'shortsword' }), [i.slot]: i.id })).length, i.id).toBeGreaterThan(i.slot === 'offHand' ? 1 : 0);
  });

  it('only for a class whose gear grants them, and only that class doubles its bonuses', () => {
    const worn = gear({ mainHand: 'woodaxe', armor: 'chainmail' });
    expect(kitOf(content, worn, 'barbarian')).toBeUndefined();
    const plain = gearBonuses(content, worn, 'barbarian'), doubled = gearBonuses(content, worn, 'adventurer');
    for (const k of Object.keys(plain) as (keyof typeof plain)[]) expect(doubled[k]).toBe(plain[k] * 2);
  });

  it('are offered while there is MP for them', () => {
    const s = dressed({ mainHand: 'shortsword' }), ids = () => choicesFor(content, s, 'red').map((c) => c.ability.id);
    expect(ids()).toEqual(['attack', 'wound']);
    red(s).mp = 0;
    expect(ids()).toEqual(['attack']);
  });
});

describe('weapon Skills', () => {
  it('Bonk! uses the higher of STR and INT, and lowers INT and MND', () => {
    const s = dressed({ mainHand: 'crystal-scepter' }), r = use(s, 'bonk');
    expect(red(s).int).toBeGreaterThan(red(s).str);
    expect(hits(r)).toEqual([blow(s, 0.8, { power: red(s).int })]);
    expect(drops(r)).toEqual(['int', 'mnd']);
  });

  it('a mace and a scepter both grant Bonk!', () => {
    for (const mainHand of ['warhammer', 'crystal-scepter', 'reliquary-mace']) expect(skillsFrom(content, gear({ mainHand }))).toEqual(['bonk']);
  });

  it('Exploit does double to a target with a condition', () => {
    const s = dressed({ mainHand: 'dagger' });
    expect(hits(use(s, 'exploit'))).toEqual([blow(s, 0.8)]);
    give(enemy(s), { type: 'slow', turns: 2 });
    expect(hits(use(s, 'exploit'))).toEqual([blow(s, 1.6)]);
  });

  it('Shred hits three times', () => {
    const s = dressed({ mainHand: 'scorpion-claws' });
    expect(hits(use(s, 'shred'))).toEqual([1, 2, 3].map(() => blow(s, 0.4)));
  });

  it('Wound bleeds for a quarter of the hit, four times', () => {
    const s = dressed({ mainHand: 'shortsword' });
    let r = use(s, 'wound');
    const [hit] = hits(r), ticks: number[] = [];
    expect(hit).toBe(blow(s, 0.75));
    for (let i = 0; i < 6; i++) { ticks.push(...only(r.events, 'damage').filter((e) => e.kind === 'bleed').map((e) => e.amount)); r = play(content, r.state); }
    expect(ticks).toEqual([1, 2, 3, 4].map(() => Math.round(hit! * 0.25)));
    expect(has(enemy(r.state), 'bleed')).toBe(false);
  });

  it('Skewer ignores half the DEF', () => {
    const s = dressed({ mainHand: 'long-spear' });
    expect(hits(use(s, 'skewer'))).toEqual([blow(s, 1, { def: roundClean(enemy(s).def / 2) })]);
  });

  it("Smash counts the weapon's own STR six times", () => {
    const s = dressed({ mainHand: 'woodaxe', head: 'wool-hood' }), axe = find(content.items, 'woodaxe').bonuses.str!;
    expect(hits(use(s, 'smash'))).toEqual([blow(s, 1, { power: red(s).str + axe * 4 })]);
  });

  it('Cleave hits every enemy', () => {
    const s = dressed({ mainHand: 'dune-greatsword' }, { spawns: [{ enemy: 'rat' }, { enemy: 'rat' }] });
    const r = play(content, s, { red: ['cleave'] });
    expect(hits(r)).toEqual([blow(s, 0.8), blow(s, 0.8)]);
  });

  it('Steam Jet is two spells on one enemy, and lowers STR and MND', () => {
    const r = use(dressed({ mainHand: 'quarterstaff' }, { spawns: [{ enemy: 'rat' }, { enemy: 'rat' }] }), 'steam-jet');
    expect(damageBy(r.events, 'red', 'enemy-1')).toHaveLength(2);
    expect(damageBy(r.events, 'red', 'enemy-2')).toEqual([]);
    expect(drops(r)).toEqual(['str', 'mnd']);
  });
});

describe('the other Skills', () => {
  it('Flurry hits twice, and twice again with Fury', () => {
    const s = dressed({ mainHand: 'dagger', offHand: 'dagger' });
    expect(hits(use(s, 'flurry'))).toEqual([blow(s, 0.7), blow(s, 0.7)]);
    give(red(s), { type: 'fury', turns: 4 });
    expect(hits(use(s, 'flurry'))).toHaveLength(4);
  });

  it('Shield Slam Slows anything but a boss', () => {
    const rat = dressed({ offHand: 'buckler' }), boss = dressed({ offHand: 'buckler' }, { spawns: [{ enemy: 'king-in-yellow' }] });
    const r = use(rat, 'shield-slam');
    expect(hits(r)).toEqual([blow(rat, 1.25)]);
    expect(has(enemy(r.state), 'slow')).toBe(true);
    expect(has(enemy(use(boss, 'shield-slam').state), 'slow')).toBe(false);
  });

  it('Vampire adds INT to STR and heals for all of it', () => {
    const s = dressed({ mainHand: 'dagger', offHand: 'rat-bone-charm' });
    red(s).hp = 1;
    const r = use(s, 'vampire');
    expect(hits(r)).toEqual([blow(s, 1.25, { power: red(s).str + red(s).int })]);
    expect(only(r.events, 'heal').find((e) => e.source === 'red')!.amount).toBe(Math.min(hits(r)[0]!, red(s).maxHp - 1));
  });

  it('Ambush goes first, and Headbutt lowers STR', () => {
    const s = dressed({ head: 'wool-hood' }), r = use(s, 'ambush');
    expect(turnOrder(r.events)[0]).toBe('red ambush');
    expect(hits(r)).toEqual([blow(s, 0.9)]);
    expect(drops(use(dressed({ head: 'white-scale-helm' }), 'headbutt'))).toEqual(['str']);
  });

  it('Second Wind heals 15%, and Brace halves the damage of the round', () => {
    const s = dressed({ armor: 'leather-jerkin' });
    red(s).hp = 1;
    expect(only(play(content, s, { red: ['second-wind'] }).events, 'heal')[0]!.amount).toBe(Math.round(red(s).maxHp * 0.15));
    const b = play(content, dressed({ armor: 'chainmail' }), { red: ['brace'] });
    expect(only(b.events, 'stance')[0]).toMatchObject({ actor: 'red', stance: 'guard' });
  });

  it('Winter Wind and Cure help the chosen ally', () => {
    const s = dressed({ armor: 'linen-robe', head: 'copper-circlet' });
    member(s, 'blue').hp = 1;
    const wind = play(content, s, { red: ['winter-wind', 'blue'] });
    expect(hits(wind)).toHaveLength(1);
    expect(only(wind.events, 'heal')[0]!.target).toBe('blue');
    give(member(s, 'blue'), { type: 'poison', turns: 5, maxHpShare: 0.05 }, { type: 'slow', turns: 5 });
    const cure = play(content, s, { red: ['cure', 'blue'] });
    expect(member(cure.state, 'blue').statuses).toEqual([]);
    expect(only(cure.events, 'heal')[0]!.amount).toBeGreaterThan(only(wind.events, 'heal')[0]!.amount);
  });

  it('Thunderfury gives the whole party Fury', () => {
    const r = play(content, dressed({ mainHand: 'quarterstaff', head: 'copper-circlet' }), { red: ['thunderfury'] });
    expect(r.state.party.every((p) => has(p, 'fury'))).toBe(true);
    expect(drops(r)).toEqual(['int']);
  });
});

describe('Kitchen Sink', () => {
  it('uses every Skill for free, aims help at the most wounded, and empties the gauge', () => {
    const s = dressed({ mainHand: 'dagger', offHand: 'rat-bone-charm', armor: 'linen-robe', head: 'copper-circlet' });
    red(s).gauge = 100;
    red(s).mp = 0;
    member(s, 'green').hp = 1;
    const r = use(s, 'kitchen-sink');
    expect(turnOrder(r.events).filter((t) => t.startsWith('red'))).toEqual(['red kitchen-sink', 'red exploit', 'red vampire', 'red winter-wind', 'red cure'].sort((a, b) => order(a) - order(b)));
    expect(only(r.events, 'heal').filter((e) => e.source === 'red').map((e) => e.target)).toContain('green');
    expect(only(r.events, 'mp').filter((e) => e.target === 'red')).toEqual([]);
    expect(only(r.events, 'gauge')[0]).toMatchObject({ target: 'red', gauge: 0 });
  });
  const order = (t: string): number => ['kitchen-sink', ...real.gearSkills.map((g) => g.skill)].indexOf(t.replace('red ', ''));

  it('leaves the plain Attack to someone with no gear', () => {
    const s = dressed({});
    red(s).gauge = 100;
    expect(choicesFor(content, s, 'red').map((c) => c.ability.id)).toEqual(['attack']);
  });

  it('carries on against the rest when the target falls', () => {
    const s = dressed({ mainHand: 'scorpion-claws', offHand: 'dagger' }, { spawns: [{ enemy: 'rat' }, { enemy: 'rat' }] });
    red(s).gauge = 100;
    enemy(s).hp = 1;
    expect(damageBy(use(s, 'kitchen-sink').events, 'red', 'enemy-2').length).toBeGreaterThan(0);
  });
});
