import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { byId, content, rawFiles } from '../data/index';
import * as schema from '../data/schema';
import { asElite } from '../engine/stats';
import { bestLoadout, budgetOf, canEquip, pointsOf } from '../sim/gear';
import { eliteFoe, enemyHit, foe, hero, plainHit, wavesFor } from '../sim/measure';

const { targets, waves, proficiency, items } = content;
const unique = (ids: string[]) => expect(ids).toEqual([...new Set(ids)]);

describe('data files', () => {
  it('has unique ids', () => {
    for (const list of [content.classes, content.abilities, content.archetypes, content.enemies, items, waves.worlds]) unique(list.map((e) => e.id));
    unique(items.map((i) => i.name));
  });

  it('refers only to things that exist', () => {
    for (const c of content.classes) for (const a of c.abilities) byId(content.abilities, a.id);
    const listed = content.actions.map((a) => a.id);
    unique(listed);
    for (const c of content.classes) expect(byId(content.actions, c.special).kind).toBe('special');
    for (const g of content.gearSkills) expect(byId(content.actions, g.skill).kind).toBe('skill');
    for (const s of content.skills) expect(content.gearSkills.some((g) => g.skill === s.id), s.id).toBe(true);
    for (const c of content.classes) for (const [slot, ids] of [['mainHand', c.starting.mainHand], ['armor', [c.starting.armor]]] as const) for (const id of ids) {
      const item = byId(items, id);
      expect(item, `${c.id} ${id}`).toMatchObject({ starter: true, slot });
      expect(canEquip(item, proficiency.classes.find((p) => p.class === c.id)!), `${c.id} ${id}`).toBe(true);
    }
    for (const f of content.forms) for (const m of f.moves) expect(byId(content.actions, m.move).kind).toBe('form-move');
    for (const a of content.actions) for (const e of a.effects) {
      if (e.do === 'form') byId(content.forms, e.form);
      if (e.do === 'damage' && e.tier !== undefined) expect(content.combat.spellTierPower).toHaveProperty(String(e.tier));
      if (e.do === 'damage' && a.element) expect(e.statDown?.stats, a.id).toEqual(content.combat.elementStats[a.element]);
    }
    for (const e of content.enemies) if (e.supportType !== undefined) byId(content.support.types, e.supportType);
    for (const e of content.enemies) { byId(waves.worlds, e.world); byId(content.archetypes, e.archetype); }
    for (const base of content.elite.baseArchetypes) byId(content.archetypes, base);
    for (const t of content.support.types) if (t.cast.kind === 'ability') byId(content.abilities, t.cast.ability);
    for (const id of [targets.referenceAttacker, ...targets.tanks, ...targets.casters]) byId(content.classes, id);
    expect(proficiency.classes.map((p) => p.class).sort()).toEqual(content.classes.map((c) => c.id).sort());
    for (const list of Object.values(targets.partyHitsToKill)) expect(list).toHaveLength(waves.worlds.length);
    for (const a of content.archetypes) expect(a.hpByWorld, a.id).toHaveLength(waves.worlds.length);
    for (const a of content.abilities) if (a.kind === 'spell' && a.element) expect(content.combat.spellTierPower).toHaveProperty(String(a.tier));
  });

  it('rejects bad data', () => {
    const sword = items.find((i) => i.slot === 'mainHand');
    expect(schema.item.safeParse(sword).success).toBe(true);
    expect(schema.item.safeParse({ ...sword, category: 'heavy' }).success).toBe(false);
    expect(schema.item.safeParse({ ...sword, band: [20, 5] }).success).toBe(false);
    expect(schema.item.safeParse({ ...sword, levelRequired: 5 }).success).toBe(false);
  });

  it('points every provisional marker at a real value and an entry in DECISIONS.md', () => {
    const decisions = readFileSync(new URL('../docs/DECISIONS.md', import.meta.url), 'utf8');
    for (const [name, file] of Object.entries(rawFiles)) for (const { path, decision } of file.provisional as { path: string; decision: string }[]) {
      let values: unknown[] = [file];
      for (const step of path.split('.')) values = values.flatMap((v) => (step === '*' ? Object.values(v as object) : [(v as Record<string, unknown>)[step]]));
      expect(values.length, `${name} ${path}`).toBeGreaterThan(0);
      for (const v of values) expect(v, `${name} ${path}`).toBeDefined();
      expect(decisions, `${name} ${path}`).toContain(`### ${decision}`);
    }
  });
});

describe('curves meet the hits-to-kill targets on every wave where the enemy appears', () => {
  const worlds = waves.worlds.map((_, w) => w);

  it.each(content.archetypes.map((a) => a.id))('party hits to kill: %s', (id) => {
    for (const w of worlds) for (const wave of wavesFor(id, w)) {
      const hits = foe(id, wave).maxHp / plainHit(hero(targets.referenceAttacker, wave), foe(id, wave));
      expect(Math.abs(hits / targets.partyHitsToKill[id][w]! - 1), `wave ${wave}: ${hits.toFixed(2)} hits`).toBeLessThanOrEqual(targets.partyHitsTolerance);
    }
  });

  it.each(targets.enemyHitShare.map((t) => [t.archetype, t.attack, t] as const))('%s %s', (_a, _k, t) => {
    for (const w of worlds) for (const wave of wavesFor(t.archetype, w)) for (const [group, band] of [[targets.tanks, t.tank], [targets.casters, t.caster]] as const) for (const c of group) {
      const target = hero(c, wave), damage = enemyHit(t.attack, foe(t.archetype, wave), target), share = damage / target.maxHp;
      expect(damage, `wave ${wave} on ${c} is on the damage floor`).toBeGreaterThan(content.combat.minDamage);
      expect(share, `wave ${wave} on ${c}`).toBeGreaterThanOrEqual(band.min);
      expect(share, `wave ${wave} on ${c}`).toBeLessThanOrEqual(band.max);
    }
  });

  it('no class ever sits on the damage floor with a plain attack', () => {
    for (const c of content.classes) for (const a of content.archetypes) for (const w of worlds) for (const wave of wavesFor(a.id, w)) {
      expect(plainHit(hero(c.id, wave), foe(a.id, wave), content.combat.roll.min), `${c.id} on ${a.id}, wave ${wave}`).toBeGreaterThan(content.combat.minDamage);
    }
  });
});

describe('elites', () => {
  it.each(content.elite.baseArchetypes)('an elite %s has its base stats raised, at the same level', (base) => {
    for (const wave of [1, 45, 89]) {
      const plain = foe(base, wave), elite = eliteFoe(base, wave);
      expect(elite.level).toBe(plain.level);
      for (const stat of content.elite.scales) expect(Math.abs(elite[stat] - plain[stat] * content.elite.statMultiplier), `${stat}, wave ${wave}`).toBeLessThanOrEqual(0.5 + 1e-6);
    }
  });

  it('raises only the listed stats and leaves the base enemy alone', () => {
    const plain = foe('bruiser', 45), before = { ...plain };
    expect(asElite(plain, { ...content.elite, scales: ['str'] })).toEqual({ ...before, str: Math.round(before.str * content.elite.statMultiplier) });
    expect(plain).toEqual(before);
  });
});

describe('items', () => {
  const bossWaves = waves.worlds.map((_, w) => (w + 1) * waves.wavesPerWorld);
  const gearWaves = waves.worlds.flatMap((_, w) => waves.rewards.gearWaves.map((g) => w * waves.wavesPerWorld + g));

  it.each(items.map((i) => [i.name, i] as const))('%s spends its budget', (_n, i) => {
    // Rounding can move a small item by a point, so allow that as well as the tolerance.
    expect(Math.abs(pointsOf(i) - budgetOf(i))).toBeLessThanOrEqual(Math.max(1, budgetOf(i) * content.itemBudget.tolerance));
  });

  it('every offer has enough items in band', () => {
    for (const wave of [...gearWaves, ...bossWaves.map((w) => w + waves.rewards.bossLookaheadWaves)]) {
      const inBand = items.filter((i) => i.band[0] <= wave && wave <= i.band[1]);
      expect(inBand.length, `wave ${wave}`).toBeGreaterThanOrEqual(waves.rewards.offers * 2);
    }
  });

  it('every class can fill all four slots from every gear wave', () => {
    for (const p of proficiency.classes) for (const wave of gearWaves) {
      const slots = new Set(items.filter((i) => i.band[0] <= wave && wave <= i.band[1] && canEquip(i, p)).map((i) => i.slot));
      if (p.dualWield) slots.add('offHand');
      expect([...slots].sort(), `${p.class}, wave ${wave}`).toEqual(['armor', 'head', 'mainHand', 'offHand']);
    }
  });

  it('a dual wielder and a two-handed user get similar attack bonuses', () => {
    for (const wave of [10, 32, 50, 65, 80]) {
      const ninja = bestLoadout('ninja', wave, { str: 1 }).bonuses.str, barb = bestLoadout('barbarian', wave, { str: 1 }).bonuses.str;
      expect(ninja / barb, `wave ${wave}`).toBeGreaterThan(0.75);
      expect(ninja / barb, `wave ${wave}`).toBeLessThan(1.25);
    }
  });
});
