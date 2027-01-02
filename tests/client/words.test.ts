/** The art covers every class and enemy, the words come from the data, and the picture never drifts from the engine. */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hasArt } from '../../client/art';
import { applyEvent, logLine } from '../../client/playback';
import { abilityText, passiveText } from '../../client/text';
import { content } from '../../data/index';
import { resolveRound, startBattle } from '../../engine/battle';
import { find } from '../../engine/content';
import { createParty } from '../../engine/party';
import { Rng } from '../../engine/rng';
import type { BattleState } from '../../engine/types';
import { randomPolicy } from '../../sim/policy';
import { variant } from '../run/helpers';

const textOf = (id: string, c = content): string => abilityText(c, find(c.actions, id));

describe('placeholder art', () => {
  it('exists for every class, form, enemy and world', () => {
    expect(content.classes.filter((c) => !hasArt.class(c.id))).toEqual([]);
    expect(content.forms.filter((f) => !hasArt.form(f.id))).toEqual([]);
    expect(content.enemies.filter((e) => !hasArt.enemy(e.id))).toEqual([]);
    expect(content.waves.worlds.filter((w) => !hasArt.world(w.id))).toEqual([]);
  });
});

describe('help text', () => {
  it('describes every ability without a gap', () => {
    for (const a of content.actions) { const text = abilityText(content, a); expect(text, a.id).toMatch(/\.$/); expect(text, a.id).not.toMatch(/undefined|NaN|\[object/); }
    for (const i of content.items) for (const p of i.passives ?? []) expect(passiveText(p), i.id).toBeTruthy();
  });

  it('says what Rage does, and nothing about losing HP', () => {
    expect(textOf('rage')).toBe('Physical damage to one enemy (2 times the damage). The user takes 1.5 times the damage for the whole round.');
  });

  it('follows the data when a number changes', () => {
    const changed = variant((c) => { c.combat.rage.damageTakenMultiplier = 1.7; });
    expect(textOf('rage', changed)).toContain('1.7 times');
  });
});

describe('the client', () => {
  it('names no class in its code', () => {
    const root = new URL('../../client/', import.meta.url), names = content.classes.map((c) => c.id).join('|');
    for (const file of readdirSync(root).filter((f) => f.endsWith('.ts'))) expect(readFileSync(new URL(file, root), 'utf8'), file).not.toMatch(new RegExp(`['"\`](${names})['"\`]`, 'i'));
  });
});

describe('playback', () => {
  /** Turn counts tick without an event, so they are left out. The screen takes them from the engine once the round has played. */
  const picture = (s: BattleState) => ({ round: s.round, outcome: s.outcome, actors: [...s.party, ...s.enemies].map((a) => ({ ...a, statuses: a.statuses.map(({ turns: _, ...rest }) => rest) })) });

  it('ends every round with the same picture as the engine', () => {
    for (let game = 0; game < 200; game++) {
      const rng = Rng.fromSeed(`picture-${game}`), wave = 1 + rng.int(90);
      const party = createParty(content, Array.from({ length: 4 }, () => rng.pick(content.classes).id), wave);
      for (const p of party) if (find(content.classes, p.classId).gear) p.kit = { skills: content.skills.filter(() => rng.chance(0.3)).map((s) => s.id), weaponStr: rng.int(40) };
      for (const p of party) if (rng.chance(0.4)) p.gauge = 100;
      let state = startBattle(content, party, wave, rng.state());
      const policy = randomPolicy(rng);
      for (let round = 0; state.outcome === 'ongoing' && round < 30; round++) {
        const shown = structuredClone(state), result = resolveRound(content, state, policy(content, state));
        for (const e of result.events) { applyEvent(shown, e); expect(logLine(content, {}, e) ?? '').not.toMatch(/undefined|NaN/); }
        state = result.state;
        expect(picture(shown)).toEqual(picture(state));
      }
    }
  });
});
