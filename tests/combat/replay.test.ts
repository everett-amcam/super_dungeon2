import { describe, expect, it } from 'vitest';
import { content } from '../../data/index';
import { resolveRound, startBattle } from '../../engine/battle';
import { find } from '../../engine/content';
import type { Spawn } from '../../engine/enemies';
import { spawnsForWave } from '../../engine/enemies';
import { createParty, levelUpParty, restoreParty } from '../../engine/party';
import { Rng } from '../../engine/rng';
import type { BattleEvent, BattleState } from '../../engine/types';
import { randomPolicy, steadyPolicy } from '../../sim/policy';
import { playRun, startingParty, type RunOptions } from '../../sim/run';
import { testContent } from './helpers';

/**
 * This run restores the party between waves, as it did before the run layer existed. tests/run/ covers the real rules.
 * "completes" depends on balance as well as on the engine. If a balance change breaks it, check
 * `npm run survey` first, then pick another seed or party.
 */
const run: RunOptions = { classIds: ['paladin', 'monk', 'shaman', 'bishop'], seed: 'exit-test-3', policy: steadyPolicy, between: 'full-restore' };

describe('exit test for phase 2: a scripted 90-wave run', () => {
  const first = playRun(content, run);

  it('completes', () => {
    expect(first.cleared).toBe(90);
    expect(first.waves.every((w) => w.outcome === 'won')).toBe(true);
    expect(first.finalState.outcome).toBe('won');
  });

  it('meets Elites and Supports on the way', () => {
    const seen = new Set(first.events.flatMap((e) => (e.type === 'action' ? [e.action] : [])));
    expect(seen).toContain('support');
    expect(seen).toContain('restore');
  });

  it('replays identically from its seed', () => {
    const second = playRun(content, run);
    expect(second.events).toEqual(first.events);
    expect(second.finalState).toEqual(first.finalState);
    expect(playRun(content, { ...run, seed: 'another' }).events).not.toEqual(first.events);
  });

  it('replays identically from the seed and the recorded commands, saved and reloaded after every round', () => {
    const reload = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
    const events: BattleEvent[] = [], recorded = reload(first.commands);
    const { party: fresh, bonusesOf } = startingParty(content, run.classIds);
    let party = fresh, rng = Rng.fromSeed(run.seed).state(), next = 0;
    for (let wave = 1; wave <= 90; wave++) {
      let state = reload(startBattle(content, party, wave, rng));
      while (state.outcome === 'ongoing') {
        const result = resolveRound(content, state, recorded[next++]!);
        events.push(...result.events);
        state = reload(result.state);
      }
      rng = state.rng;
      const levelled = levelUpParty(content, state.party, state.wave + 1, bonusesOf);
      events.push(...levelled.events);
      party = restoreParty(levelled.party).map((p, i) => (wave % 15 === 0 ? p : { ...p, gauge: levelled.party[i]!.gauge, aura: levelled.party[i]!.aura }));
    }
    expect(next).toBe(recorded.length);
    expect(events).toEqual(first.events);
  });
});

/** Rebuilds what the player sees from events alone, the way the presentation layer will. */
function mirror(start: BattleState) {
  const actors = new Map([...start.party, ...start.enemies].map((a) => [a.id, {
    hp: a.hp, mp: a.mp, statuses: a.statuses.map((s) => (s.type === 'stat-down' ? `stat-down ${s.stat}` : s.type)),
    ...(a.side === 'party' && { gauge: a.gauge, aura: a.aura, challenge: a.challenge, form: a.form, stance: a.stance }),
  }]));
  const get = (id: string) => actors.get(id)!;
  let outcome = 'ongoing';
  return {
    apply(e: BattleEvent) {
      switch (e.type) {
        case 'damage': case 'heal': get(e.target).hp = e.hp; break;
        case 'mp': get(e.target).mp = e.mp; break;
        case 'gauge': get(e.target).gauge = e.gauge; break;
        case 'aura': get(e.actor).aura = e.aura; break;
        case 'challenge': get(e.actor).challenge = e.target; break;
        case 'stance': get(e.actor).stance = e.stance; break;
        case 'form': get(e.actor).form = e.form === null ? null : { id: e.form, actionsLeft: e.actionsLeft }; break;
        case 'status': case 'status-end': {
          const name = e.type === 'status' ? (e.status.type === 'stat-down' ? `stat-down ${e.status.stat}` : e.status.type) : e.stat ? `stat-down ${e.stat}` : e.status;
          const actor = get(e.target);
          actor.statuses = actor.statuses.filter((s) => s !== name);
          if (e.type === 'status') actor.statuses.push(name);
          break;
        }
        case 'battle-end': outcome = e.outcome; break;
        default: break;
      }
    },
    view: () => ({ outcome, actors: Object.fromEntries(actors) }),
  };
}

describe('random play', () => {
  // Every class, every enemy, Elites and Supports, with any legal command. This finds what the scripted player never does.
  const wild = testContent((c) => { c.combat.roll = content.combat.roll; });
  const passives = wild.items.flatMap((i) => i.passives ?? []);
  const used = new Set<string>(), enemyActions = new Set<string>(), kinds = new Set<string>();

  it('keeps every state legal, and its events tell the whole story', () => {
    for (let game = 0; game < 800; game++) {
      const rng = Rng.fromSeed(`wild-${game}`);
      const level = 1 + rng.int(90);
      const pool: Spawn[] = [...wild.enemies.filter((e) => e.archetype !== 'boss').flatMap((e) => (wild.elite.baseArchetypes.includes(e.archetype) ? [{ enemy: e.id }, { enemy: e.id, elite: true }] : [{ enemy: e.id }]))];
      const spawns = rng.chance(0.2) ? spawnsForWave(wild, 15 * (1 + rng.int(6))) : Array.from({ length: 1 + rng.int(4) }, () => rng.pick(pool));
      const party = createParty(wild, Array.from({ length: 4 }, () => rng.pick(wild.classes).id), level);
      for (const p of party) if (find(wild.classes, p.classId).gear) p.kit = { skills: wild.skills.filter(() => rng.chance(0.3)).map((s) => s.id), weaponStr: rng.int(40) };
      for (const p of party) if (rng.chance(0.6)) p.kit = { skills: [], weaponStr: 0, ...p.kit, passives: Array.from({ length: 3 }, () => rng.pick(passives)) };
      for (const p of party) if (rng.chance(0.4)) p.gauge = 100;
      // Sometimes start with characters already down, as after a hard wave.
      if (rng.chance(0.3)) party.slice(1).forEach((p) => { if (rng.chance(0.5)) Object.assign(p, { hp: 0, gauge: 0 }); });
      let state = startBattle(wild, party, level, rng.state(), spawns);
      const policy = randomPolicy(rng);
      for (let round = 0; state.outcome === 'ongoing' && round < 40; round++) {
        const shown = mirror(state);
        const result = resolveRound(wild, state, policy(wild, state));
        for (const e of result.events) {
          shown.apply(e);
          kinds.add(e.type);
          if (e.type === 'action') (e.actor.startsWith('enemy') ? enemyActions : used).add(e.action);
          if (e.type === 'damage') expect(Number.isInteger(e.amount) && e.amount >= 1).toBe(true);
        }
        state = result.state;
        const { actors, outcome } = shown.view();
        expect(outcome).toBe(state.outcome);
        for (const a of [...state.party, ...state.enemies]) {
          const { statuses, ...rest } = actors[a.id]!;
          expect(a).toMatchObject(rest);
          expect([...statuses].sort()).toEqual(a.statuses.map((s) => (s.type === 'stat-down' ? `stat-down ${s.stat}` : s.type)).sort());
          expect(Number.isInteger(a.hp) && a.hp >= 0 && a.hp <= a.maxHp, `${a.id} hp ${a.hp}`).toBe(true);
          expect(Number.isInteger(a.mp) && a.mp >= 0 && a.mp <= a.maxMp, `${a.id} mp ${a.mp}`).toBe(true);
          if (a.hp === 0) expect(a.statuses).toEqual([]);
          if (a.side === 'party') {
            expect(a.gauge >= 0 && a.gauge <= 100).toBe(true);
            expect(a.stance).toBeNull();
            if (a.challenge) expect(state.enemies.find((e) => e.id === a.challenge)!.hp).toBeGreaterThan(0);
          }
        }
        expect(JSON.parse(JSON.stringify(state))).toEqual(state);
      }
    }
  });

  it('reached every ability, every enemy action and every kind of event', () => {
    // Feral shows up as the move it picked.
    expect([...used].sort()).toEqual(wild.actions.map((a) => a.id).filter((id) => id !== 'feral').sort());
    expect([...enemyActions].sort()).toEqual(['attack', 'breath', 'heavy-hit', 'orison', 'support']);
    // A lost action is too rare to rely on here. round.test.ts covers it.
    expect([...kinds].filter((k) => k !== 'action-lost').sort()).toEqual(['action', 'aura', 'battle-end', 'challenge', 'damage', 'form', 'gauge', 'heal', 'ko', 'mp', 'resisted', 'round-end', 'round-start', 'stance', 'status', 'status-end']);
  });
});
