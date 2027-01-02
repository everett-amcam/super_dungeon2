import { describe, expect, it } from 'vitest';
import type { Passive } from '../../data/schema';
import { choicesFor, startBattle } from '../../engine/battle';
import type { BattleState } from '../../engine/types';
import { damageBy, enemy, give, has, member, only, play, scene, testContent, type Scene } from './helpers';

const content = testContent();
type Kind = Passive['kind'];
/** The same scene with and without one passive on Red. */
const pair = (kind: Kind, amount: number, set: Scene = {}, element?: Passive['element']): [BattleState, BattleState] => {
  const bare = scene(content, set), dressed = structuredClone(bare);
  member(dressed, 'red').kit = { skills: [], weaponStr: 0, passives: [{ kind, amount, ...(element && { element }) }] };
  return [bare, dressed];
};
const four = (c: string): string[] => [c, 'monk', 'bishop', 'sorceress'];
const near = (got: number, want: number): void => { expect(Math.abs(got - want), `${got} against ${want}`).toBeLessThanOrEqual(1); };
const hit = (s: BattleState, order: [string, string?]): number => damageBy(play(content, s, { red: order }).events, 'red')[0]!;

describe('damage dealt', () => {
  it('physical, spell and boss bonuses apply to their own kind only', () => {
    let [bare, worn] = pair('physical-damage', 0.2);
    near(hit(worn, ['attack', 'enemy-1']), hit(bare, ['attack', 'enemy-1']) * 1.2);
    [bare, worn] = pair('physical-damage', 0.2, { classes: four('sorceress') });
    expect(hit(worn, ['fire1'])).toBe(hit(bare, ['fire1']));
    [bare, worn] = pair('spell-damage', 0.2, { classes: four('sorceress') });
    near(hit(worn, ['fire1']), hit(bare, ['fire1']) * 1.2);
    [bare, worn] = pair('boss-damage', 0.2);
    expect(hit(worn, ['attack', 'enemy-1'])).toBe(hit(bare, ['attack', 'enemy-1']));
    const boss = content.enemies.find((e) => e.archetype === 'boss')!.id;
    [bare, worn] = pair('boss-damage', 0.2, { spawns: [{ enemy: boss }] });
    near(hit(worn, ['attack', 'enemy-1']), hit(bare, ['attack', 'enemy-1']) * 1.2);
  });

  it('The Black Star strengthens Spells only against a lone enemy', () => {
    let [bare, worn] = pair('lone-target-spells', 0.5, { classes: four('sorceress') });
    near(hit(worn, ['fire1']), hit(bare, ['fire1']) * 1.5);
    [bare, worn] = pair('lone-target-spells', 0.5, { classes: four('sorceress'), spawns: [{ enemy: 'rat' }, { enemy: 'rat' }] });
    expect(hit(worn, ['fire1'])).toBe(hit(bare, ['fire1']));
  });

  it('The Thousand Hands always strikes twice', () => {
    const [bare, worn] = pair('always-fury', 1);
    expect(damageBy(play(content, bare).events, 'red')).toHaveLength(1);
    expect(damageBy(play(content, worn).events, 'red')).toHaveLength(2);
  });

  it('poisons on a physical hit', () => {
    const [bare, worn] = pair('poison-on-hit', 1);
    expect(has(enemy(play(content, bare).state), 'poison')).toBe(false);
    expect(has(enemy(play(content, worn).state), 'poison')).toBe(true);
  });
});

describe('damage taken', () => {
  const taken = (s: BattleState, order: [string, string?] = ['attack', 'enemy-1']): number => damageBy(play(content, s, { red: order }).events, 'enemy-1', 'red').reduce((a, b) => a + b, 0);
  const alone = (s: BattleState): BattleState => { for (const p of s.party) if (p.id !== 'red') p.hp = 0; for (const p of s.party) { p.maxHp = 1_000_000; if (p.id === 'red') p.hp = p.maxHp; } return s; };

  it("The World's End makes Rage safe", () => {
    const [bare, worn] = pair('safe-rage', 1);
    near(taken(alone(bare), ['rage', 'enemy-1']), taken(alone(worn), ['rage', 'enemy-1']) * content.combat.rage.damageTakenMultiplier);
  });

  it('heavy hits and orisons are softened, the orison only for its element', () => {
    const only_ = testContent((c) => { for (const e of c.enemies) if (e.ability && e.archetype !== 'boss') e.ability.chance = 1; });
    const sum = (s: BattleState): number => damageBy(play(only_, s).events, 'enemy-1', 'red').reduce((a, b) => a + b, 0);
    let [bare, worn] = pair('heavy-hit-taken', -0.5, { spawns: [{ enemy: 'goblin' }] });
    near(sum(alone(worn)), sum(alone(bare)) / 2);
    const fire = content.enemies.find((e) => e.ability?.kind === 'orison' && e.ability.element === 'fire')!.id;
    [bare, worn] = pair('element-damage-taken', -0.5, { spawns: [{ enemy: fire }] }, 'fire');
    near(sum(alone(worn)), sum(alone(bare)) / 2);
    [bare, worn] = pair('element-damage-taken', -0.5, { spawns: [{ enemy: fire }] }, 'frost');
    expect(sum(alone(worn))).toBe(sum(alone(bare)));
  });

  it('The Last Wall turns every attack to a Guarding wearer, but not one from a Challenged enemy', () => {
    const spawns = [{ enemy: 'rat' }, { enemy: 'rat' }, { enemy: 'rat' }], classes = ['paladin', 'paladin', 'bishop', 'sorceress'];
    const targets = (s: BattleState, blue: [string, string?], red: [string, string?] = ['guard']): string[] => only(play(content, s, { red, blue }).events, 'damage').filter((e) => e.source?.startsWith('enemy')).map((e) => e.target);
    const [, worn] = pair('guard-draws-attacks', 1, { classes, spawns });
    expect(targets(worn, ['attack', 'enemy-1'])).toEqual(['red', 'red', 'red']);
    expect(targets(worn, ['challenge', 'enemy-2']).sort()).toEqual(['blue', 'red', 'red']);
  });

  it('The Undying Coat saves its wearer once a battle', () => {
    const [, worn] = pair('survive-once', 0.3);
    const s = alone(worn);
    member(s, 'red').maxHp = 1000; member(s, 'red').hp = 1;
    const first = play(content, s);
    expect(member(first.state, 'red')).toMatchObject({ hp: 300, survived: true });
    expect(only(first.events, 'ko')).toEqual([]);
    member(first.state, 'red').hp = 1;
    const second = play(content, first.state);
    expect(second.state.outcome).toBe('lost');
    const again = startBattle(content, [{ ...member(first.state, 'red'), hp: 10 }], 50, s.rng);
    expect(again.party[0]!.survived).toBeUndefined();
  });

  it('conditions do not stick to someone immune', () => {
    const [bare, worn] = pair('debuff-immunity', 1, { spawns: [{ enemy: content.enemies.find((e) => e.ability?.kind === 'orison')!.id }] });
    const sure = testContent((c) => { for (const e of c.enemies) if (e.ability && e.archetype !== 'boss') e.ability.chance = 1; });
    expect(has(member(play(sure, alone(bare)).state, 'red'), 'stat-down')).toBe(true);
    expect(has(member(play(sure, alone(worn)).state, 'red'), 'stat-down')).toBe(false);
  });
});

describe('recovery and costs', () => {
  const gains = (s: BattleState, type: 'heal' | 'mp'): number => only(play(content, s).events, type).filter((e) => e.target === 'red').reduce((n, e) => n + (e.type === 'heal' ? e.amount : e.change), 0);
  const worn_ = (kind: Kind, set: Scene = {}): BattleState => { const [, s] = pair(kind, 0.1, set), red = member(s, 'red'); Object.assign(red, { maxHp: 100_000, hp: 50_000, maxMp: 500, mp: 100 }); return s; };

  it('comes back each round, or on a kill', () => {
    expect(gains(worn_('end-of-round-hp'), 'heal')).toBe(10_000);
    expect(gains(worn_('end-of-round-mp'), 'mp')).toBe(50);
    const kill = (kind: Kind): BattleState => { const s = worn_(kind, { enemyHp: 1, spawns: [{ enemy: 'rat' }, { enemy: 'rat' }] }); for (const p of s.party) if (p.id !== 'red') p.hp = 0; return s; };
    expect(gains(kill('heal-on-kill'), 'heal')).toBe(10_000);
    expect(gains(kill('mp-on-kill'), 'mp')).toBe(50);
    expect(gains(worn_('heal-on-kill'), 'heal')).toBe(0);
  });

  it('the gauge starts higher and fills faster', () => {
    const [bare, worn] = pair('limit-gauge-gain', 0.5, { enemyHp: 1 });
    expect(member(play(content, worn, { red: ['attack', 'enemy-1'] }).state, 'red').gauge).toBeCloseTo(member(play(content, bare, { red: ['attack', 'enemy-1'] }).state, 'red').gauge * 1.5);
    const [, ready] = pair('start-wave-gauge', 0.15);
    expect(startBattle(content, ready.party, 50, ready.rng).party[0]!.gauge).toBe(15);
  });

  it('abilities cost less, and can be afforded with less', () => {
    const [bare, worn] = pair('mp-cost', -0.2, { classes: four('sorceress') });
    for (const s of [bare, worn]) member(s, 'red').mp = 4;
    const ids = (s: BattleState): string[] => choicesFor(content, s, 'red').map((c) => c.ability.id);
    expect(ids(bare)).not.toContain('fire1');
    expect(ids(worn)).toContain('fire1');
    expect(member(play(content, worn, { red: ['fire1'] }).state, 'red').mp).toBe(0);
  });

  it('healing is stronger, and The First Dawn shares it', () => {
    const healed = (s: BattleState, who: string): number => { for (const p of s.party) Object.assign(p, { maxHp: 100_000, hp: 50_000 }); return only(play(content, s, { red: ['heal2', 'blue'] }).events, 'heal').filter((e) => e.target === who).reduce((n, e) => n + e.amount, 0); };
    let [bare, worn] = pair('healing-done', 0.2, { classes: ['bishop', 'monk', 'bishop', 'sorceress'] });
    near(healed(worn, 'blue'), healed(bare, 'blue') * 1.2);
    [bare, worn] = pair('shared-healing', 0.5, { classes: ['bishop', 'monk', 'bishop', 'sorceress'] });
    expect(healed(bare, 'yellow')).toBe(0);
    near(healed(worn, 'yellow'), healed(bare, 'blue') / 2);
    near(healed(worn, 'red'), healed(bare, 'blue') / 2);
  });
});

it('an enemy poisoned by gear uses the numbers in combat.json', () => {
  const [, worn] = pair('poison-on-hit', 1);
  give(enemy(worn), { type: 'slow', turns: 3 });
  expect(only(play(content, worn).events, 'status').find((e) => e.status.type === 'poison')!.status).toMatchObject(content.combat.gearPoison);
});
