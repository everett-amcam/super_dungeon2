/**
 * Turning the engine's events into something to watch. `applyEvent` moves the picture forward one
 * event at a time, using only values the event carries, and `logLine` says it in words.
 */
import { find, type Content } from '../engine/content';
import type { RunEvent } from '../engine/run';
import type { Actor, BattleState, Status } from '../engine/types';
import { capital, percent, statName, statusBadge } from './text';

const actorIn = (state: BattleState, id: string): Actor | undefined => [...state.party, ...state.enemies].find((a) => a.id === id);
const same = (s: Status, type: Status['type'], stat?: string): boolean => s.type === type && (s.type !== 'stat-down' || s.stat === stat);

/** Changes `shown`, which must be the screen's own copy. */
export function applyEvent(shown: BattleState, e: RunEvent): void {
  const member = (id: string) => shown.party.find((p) => p.id === id);
  const set = (id: string, change: Partial<Actor>): void => { const a = actorIn(shown, id); if (a) Object.assign(a, change); };
  switch (e.type) {
    case 'damage': case 'heal': set(e.target, { hp: e.hp }); break;
    case 'mp': set(e.target, { mp: e.mp }); break;
    case 'status': case 'status-end': {
      const target = actorIn(shown, e.target);
      if (!target) break;
      const [type, stat] = e.type === 'status' ? [e.status.type, e.status.type === 'stat-down' ? e.status.stat : undefined] : [e.status, e.stat];
      target.statuses = target.statuses.filter((s) => !same(s, type, stat));
      if (e.type === 'status') target.statuses.push({ ...e.status });
      break;
    }
    case 'gauge': { const m = member(e.target); if (m) m.gauge = e.gauge; break; }
    case 'aura': { const m = member(e.actor); if (m) m.aura = e.aura; break; }
    case 'stance': { const m = member(e.actor); if (m) m.stance = e.stance; break; }
    case 'challenge': { const m = member(e.actor); if (m) m.challenge = e.target; break; }
    case 'form': { const m = member(e.actor); if (m) m.form = e.form === null ? null : { id: e.form, actionsLeft: e.actionsLeft }; break; }
    case 'round-end': shown.round = e.round; break;
    case 'battle-end': shown.outcome = e.outcome; break;
    default: break;
  }
}

export function logLine(content: Content, names: Record<string, string>, e: RunEvent): string | null {
  const name = (id: string): string => names[id] ?? capital(id);
  switch (e.type) {
    case 'round-start': return `Round ${e.round}`;
    case 'action': return `${name(e.actor)}: ${e.name}${e.targets.length === 1 && e.targets[0] !== e.actor ? ` on ${name(e.targets[0]!)}` : ''}`;
    case 'action-lost': return `${name(e.actor)} cannot use ${e.name}: ${e.reason === 'no-mp' ? 'not enough MP' : 'nobody to use it on'}`;
    case 'damage': return `${name(e.target)} takes ${e.amount}${e.kind === 'poison' ? ' from poison' : e.kind === 'bleed' ? ' from bleeding' : ''}`;
    case 'heal': return e.revived ? `${name(e.target)} is back with ${e.hp} HP` : `${name(e.target)} recovers ${e.amount} HP`;
    case 'mp': return e.change > 0 ? `${name(e.target)} recovers ${e.change} MP` : null;
    case 'status': return `${name(e.target)}: ${statusBadge(content, e.status).text.split(/[:.] /)[0]}`;
    case 'resisted': return `${name(e.target)} is not affected by ${{ poison: 'Poison', slow: 'Slow', bleed: 'bleeding', 'stat-down': 'another stat drop', empower: 'a weaker Empower', fury: 'Fury', lifelink: 'Lifelink' }[e.status]}`;
    case 'status-end': return `${name(e.target)}: ${e.stat ? `${statName(e.stat)} drop` : capital(e.status)} ends`;
    case 'aura': return e.aura ? null : `${name(e.actor)}'s Aura ends`;
    case 'form': return e.form ? null : `${name(e.actor)} changes back`;
    case 'ko': return `${name(e.target)} ${names[e.target]?.length && e.target.startsWith('enemy') ? 'is defeated' : "is KO'd"}`;
    case 'battle-end': return e.outcome === 'won' ? 'Wave cleared' : 'The party has fallen';
    default: return null;
  }
}

export interface LevelNews { character: string; level: number; learned: string[] }
/** Who levelled up in these events, and what they learned. */
export function levelNews(content: Content, classOf: (character: string) => string, events: readonly RunEvent[]): LevelNews[] {
  return events.flatMap((e) => (e.type === 'level-up'
    ? [{ character: e.target, level: e.level, learned: find(content.classes, classOf(e.target)).abilities.filter((a) => a.level === e.level).map((a) => find(content.actions, a.id).name) }]
    : []));
}

export type Speed = 'normal' | 'fast' | 'instant';
export const SPEEDS: Record<Speed, number> = { normal: 1, fast: 0.35, instant: 0 };
/** How long an event stays on screen before the next, in milliseconds at normal speed. */
export function pause(e: RunEvent, next: RunEvent | undefined): number {
  switch (e.type) {
    case 'action': return 650;
    case 'action-lost': return 700;
    // An area attack lands on everyone almost together.
    case 'damage': case 'heal': return next?.type === e.type && 'target' in next && next.target !== e.target ? 90 : 330;
    case 'ko': return 350;
    case 'resisted': return 160;
    case 'status': return next?.type === 'status' ? 40 : 160;
    case 'battle-end': return 900;
    default: return 0;
  }
}
export const gaugeText = (gauge: number): string => percent(Math.floor(gauge) / 100);
