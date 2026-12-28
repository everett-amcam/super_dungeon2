import { describe, expect, it } from 'vitest';
import { byId, content } from '../data/index';
import { heavyHitDamage, magicDamage, physicalDamage, spellbladeDamage } from '../engine/damage';
import * as old from '../sim/legacy/model';
import { foe, hero } from '../sim/measure';

const LEVELS = Array.from({ length: 90 }, (_, i) => i + 1);
const LEGACY_CLASSES = ['Barbarian', 'Sorceress', 'Bishop', 'Valkyrie', 'Ninja', 'Shaman', 'Monk', 'Sylvan'] as const;
const rules = content.combat;

describe('carried over from the current game', () => {
  it.each(LEGACY_CLASSES)('%s has the same STR, DEF, INT, MND and MP at every level', (name) => {
    for (const level of LEVELS) {
      const was = old.legacyHero(name, level), now = hero(name.toLowerCase(), level);
      // The one intended difference: the Monk gets the MND bonus that the current code never applies.
      const mnd = name === 'Monk' ? was.mnd + level : was.mnd;
      expect({ level, str: now.str, def: now.def, int: now.int, mnd: now.mnd, mp: now.maxMp })
        .toEqual({ level, str: was.str, def: was.def, int: was.int, mnd, mp: was.maxMp });
    }
  });

  it('Weakling, Bruiser, Caster and Boss keep their DEF and MND on every wave', () => {
    for (const a of ['Weakling', 'Bruiser', 'Caster', 'Boss'] as const) for (const wave of LEVELS) {
      const was = old.legacyFoe(a, wave), now = foe(a.toLowerCase() as Lowercase<typeof a>, wave);
      expect({ a, wave, def: now.def, mnd: now.mnd }).toEqual({ a, wave, def: was.def, mnd: was.mnd });
    }
  });

  it('abilities unlock at the same levels', () => {
    const key = (id: string) => id.toLowerCase().replaceAll('-', '');
    for (const name of LEGACY_CLASSES) {
      const was = [...(old.legacyUnlocks.initial[name] ?? []).map((p) => `1 ${key(p)}`),
        ...Object.entries(old.legacyUnlocks.schedule).flatMap(([level, by]) => (by[name] ?? []).map((p) => `${level} ${key(p)}`))];
      // Restore was commented out of the original. Rett brought it back.
      const now = byId(content.classes, name.toLowerCase()).abilities.filter((a) => !a.id.startsWith('restore')).map((a) => `${a.level} ${key(a.id)}`);
      expect(now.sort(), name).toEqual(was.sort());
    }
  });

  it('the damage formulas reproduce numbers recorded from the running game', () => {
    for (const s of old.legacySamples) {
      const roll = 1.5 + s.r * 0.45;
      const [barb, sorc, ninja] = (['Barbarian', 'Sorceress', 'Ninja'] as const).map((c) => old.legacyHero(c, s.level)) as [ReturnType<typeof hero>, ReturnType<typeof hero>, ReturnType<typeof hero>];
      // Wave 1 opens with a Weakling and waves 15, 45 and 90 are bosses.
      const enemy = old.legacyFoe(s.level === 1 ? 'Weakling' : 'Boss', s.level);
      expect({
        attack: physicalDamage(barb, enemy, roll, rules), rage: physicalDamage(barb, enemy, 3, rules), spell3: magicDamage(sorc, enemy, 3, roll, rules),
        spellblade: spellbladeDamage(ninja, enemy, roll, rules), incomingAttack: physicalDamage(enemy, sorc, roll, rules), orison: magicDamage(enemy, barb, 1.25, roll, rules),
      }).toEqual({ attack: s.attack, rage: s.rage, spell3: s.spell3, spellblade: s.spellblade, incomingAttack: s.incomingAttack, orison: s.orison });
    }
  });
});

it("the bruiser's heavy hit is the spec formula: (level + STR) x 3 - 2 x (level + DEF)", () => {
  expect(heavyHitDamage({ level: 10, str: 40 }, { level: 10, def: 27 }, rules)).toBe(50 * 3 - 2 * 37);
  expect(heavyHitDamage({ level: 1, str: 1 }, { level: 1, def: 99 }, rules)).toBe(rules.minDamage);
});
