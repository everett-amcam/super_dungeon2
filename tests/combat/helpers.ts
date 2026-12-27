import { content as real } from '../../data/index';
import { awaitingCommand, resolveRound, startBattle } from '../../engine/battle';
import type { Content } from '../../engine/content';
import { find } from '../../engine/content';
import type { Spawn } from '../../engine/enemies';
import { createParty } from '../../engine/party';
import { Rng } from '../../engine/rng';
import type { BattleEvent, BattleState, Command, Enemy, PartyMember, Status } from '../../engine/types';

type EventOf<T extends BattleEvent['type']> = Extract<BattleEvent, { type: T }>;
export const only = <T extends BattleEvent['type']>(events: readonly BattleEvent[], type: T): EventOf<T>[] =>
  events.filter((e): e is EventOf<T> => e.type === type);

/** The three kinds of Support, which have no named enemies yet (P-15). */
export const SUPPORTS = ['healer', 'poisoner', 'slower'] as const;

/**
 * Game data with the damage roll fixed at 1.7, so expected numbers can be worked out, plus one
 * stand-in enemy for each kind of Support. `change` edits this copy only.
 */
export function testContent(change: (c: Content) => void = () => {}): Content {
  const c = structuredClone(real);
  c.combat.roll = { min: 1.7, max: 1.7 };
  for (const type of SUPPORTS) c.enemies.push({ id: `test-${type}`, name: `Test ${type}`, world: 'overworld', archetype: 'support', supportType: type });
  change(c);
  return c;
}
export const ROLL = 1.7;

export interface Scene {
  classes?: string[];
  level?: number;
  wave?: number;
  spawns?: Spawn[];
  seed?: string | number;
  /** Enemies get this much HP, so nothing dies by accident. */
  enemyHp?: number;
}

export function scene(content: Content, { classes = ['barbarian', 'monk', 'bishop', 'sorceress'], level = 50, wave = level, spawns = [{ enemy: 'rat' }], seed = 1, enemyHp = 1_000_000 }: Scene = {}): BattleState {
  const state = startBattle(content, createParty(content, classes, level), wave, Rng.fromSeed(seed).state(), spawns);
  for (const e of state.enemies) { e.maxHp = enemyHp; e.hp = enemyHp; }
  return state;
}

export const member = (state: BattleState, id: string): PartyMember => find(state.party, id);
export const enemy = (state: BattleState, n = 1): Enemy => find(state.enemies, `enemy-${n}`);
export const give = (actor: PartyMember | Enemy, ...statuses: Status[]): void => { actor.statuses.push(...statuses); };
export const has = (actor: PartyMember | Enemy, type: Status['type']): boolean => actor.statuses.some((s) => s.type === type);

/** Plays a round. Anyone without an order makes a plain Attack, or uses their Special if the gauge is full. */
export function play(content: Content, state: BattleState, orders: Record<string, [ability: string, target?: string]> = {}): { state: BattleState; events: BattleEvent[] } {
  const target = state.enemies.find((e) => e.hp > 0)?.id;
  const commands = awaitingCommand(state).map((m): Command => {
    const order = orders[m.id];
    if (order) return { actor: m.id, ability: order[0], ...(order[1] && { target: order[1] }) };
    if (m.gauge >= content.combat.limitGauge.max) return { actor: m.id, ability: find(content.classes, m.classId).special };
    return { actor: m.id, ability: 'attack', ...(target && { target }) };
  });
  return resolveRound(content, state, commands);
}

export const damageBy = (events: readonly BattleEvent[], source: string, target?: string): number[] =>
  only(events, 'damage').filter((e) => e.source === source && (target === undefined || e.target === target)).map((e) => e.amount);
/** Who acted, in order. */
export const turnOrder = (events: readonly BattleEvent[]): string[] => only(events, 'action').map((e) => `${e.actor} ${e.action}`);
