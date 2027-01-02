import type { Passive, StatKey } from '../data/schema';
import type { RngState } from './rng';

/**
 * Everything here is plain JSON: a state can be saved, reloaded and continued, and an event
 * list can be stored and played back.
 */

/**
 * `turns` counts down at the end of each round and the status goes when it would fall below 0,
 * so a status with 4 turns covers the round it lands in and 4 more.
 */
export type Status =
  | { type: 'empower'; turns: number; rank: number }
  | { type: 'fury'; turns: number }
  | { type: 'lifelink'; turns: number; share: number }
  | { type: 'poison'; turns: number; maxHpShare: number }
  | { type: 'slow'; turns: number }
  /** Loses `amount` HP at the end of each round. */
  | { type: 'bleed'; turns: number; amount: number }
  | { type: 'stat-down'; turns: number; stat: StatKey; share: number };
export type StatusType = Status['type'];
export type Stance = 'rage' | 'guard';

interface ActorBase {
  id: string;
  level: number;
  maxHp: number;
  maxMp: number;
  hp: number;
  mp: number;
  str: number;
  def: number;
  int: number;
  mnd: number;
  statuses: Status[];
}

/** `skills` and `weaponStr`, the part of STR that comes from the weapon in the main hand, are only for a class whose gear grants Skills. */
export interface Kit { skills: string[]; weaponStr: number; passives?: Passive[] }

export interface PartyMember extends ActorBase {
  side: 'party';
  classId: string;
  /** Limit gauge, from 0 to combat.limitGauge.max. */
  gauge: number;
  /** Set when the command is chosen, and lasts the round. */
  stance: Stance | null;
  aura: string | null;
  /** The enemy this character has Challenged. */
  challenge: string | null;
  /** Rounds the Challenge still holds, when it is on a boss and the rules limit it. */
  challengeRounds?: number;
  /** In a form the player can only choose Feral, another form or the Special. */
  form: { id: string; actionsLeft: number } | null;
  /** What worn gear gives beyond stats. */
  kit?: Kit;
  /** Gear has already saved this character from a KO in this battle. */
  survived?: true;
}

export interface Enemy extends ActorBase {
  side: 'enemy';
  enemyId: string;
  elite: boolean;
  /** A Challenge on it has run out, and the rules allow no second one. */
  challengeSpent?: true;
}

export type Actor = PartyMember | Enemy;
export type Outcome = 'ongoing' | 'won' | 'lost';

export interface BattleState {
  wave: number;
  /** Rounds finished. */
  round: number;
  outcome: Outcome;
  party: PartyMember[];
  enemies: Enemy[];
  rng: RngState;
}

/** One per living character. `target` only for abilities that let the player pick. */
export interface Command {
  actor: string;
  ability: string;
  target?: string;
}

export type DamageKind = 'physical' | 'magic' | 'breath' | 'poison' | 'bleed';

/** What happened, in order. `hp`, `mp` and `gauge` are the values afterwards. */
export type BattleEvent =
  | { type: 'round-start'; round: number }
  | { type: 'stance'; actor: string; stance: Stance | null }
  | { type: 'action'; actor: string; action: string; name: string; targets: string[] }
  | { type: 'action-lost'; actor: string; name: string; reason: 'no-mp' | 'no-target' }
  | { type: 'damage'; source: string | null; target: string; amount: number; kind: DamageKind; hp: number }
  | { type: 'heal'; source: string | null; target: string; amount: number; revived: boolean; hp: number }
  | { type: 'mp'; target: string; change: number; mp: number }
  | { type: 'status'; target: string; status: Status }
  | { type: 'resisted'; target: string; status: StatusType }
  | { type: 'status-end'; target: string; status: StatusType; stat?: StatKey }
  | { type: 'gauge'; target: string; gauge: number }
  | { type: 'aura'; actor: string; aura: string | null }
  | { type: 'challenge'; actor: string; target: string | null }
  | { type: 'form'; actor: string; form: string | null; actionsLeft: number }
  | { type: 'ko'; target: string; by: string | null }
  | { type: 'round-end'; round: number }
  | { type: 'battle-end'; outcome: 'won' | 'lost' }
  | { type: 'level-up'; target: string; level: number; maxHp: number; maxMp: number };
