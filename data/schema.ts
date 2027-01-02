import { z } from 'zod';

const id = z.string().regex(/^[a-z][a-z0-9-]*$/, 'ids are lowercase words joined by hyphens');
const positive = z.number().positive();
const nonNegative = z.number().nonnegative();
const share = z.number().min(0).max(1);
const wave = z.number().int().min(1);

/** Marks values that Rett has not confirmed. `path` points into the same file. */
const provisional = z.array(z.strictObject({ path: z.string(), decision: z.string().regex(/^P-\d\d$/) }));
const file = <T extends z.ZodRawShape>(shape: T) => z.strictObject({ provisional, ...shape });

// --- Equipment categories ---
export const weaponCategory = z.enum(['simple', 'martial']);
export const weaponFamily = z.enum(['dagger', 'mace', 'scepter', 'staff', 'claws', 'sword', 'axe', 'spear']);
export const armorCategory = z.enum(['light', 'medium', 'heavy']);
export const headCategory = z.enum(['circlet', 'hood', 'helm']);
export const offHandCategory = z.enum(['shield', 'focus']);
export const slot = z.enum(['mainHand', 'offHand', 'armor', 'head']);

// --- Classes ---
const gainCycle = z.array(z.number().int().nonnegative()).min(1);
const fourStats = <T extends z.ZodType>(v: T) => z.strictObject({ str: v, def: v, int: v, mnd: v });

export const classDef = z.strictObject({
  id, name: z.string(),
  commands: z.array(id).min(1),
  special: id,
  baseStats: fourStats(z.number().int().positive()),
  /** Starter items that fill these slots when the party sets out with them empty. Of the weapons, the first that leaves the off hand alone. */
  starting: z.strictObject({ mainHand: z.array(id).min(1), armor: id }),
  /** Gain per level as a repeating cycle starting at level 1: [1, 2] is +1 on odd levels, +2 on even. */
  statGain: fourStats(gainCycle),
  /** Maximum HP is base + perLevel x level. */
  hp: z.strictObject({ base: positive, perLevel: positive }),
  mp: z.strictObject({ base: nonNegative, perLevel: nonNegative, compoundRate: z.number().min(1), cap: nonNegative }),
  abilities: z.array(z.strictObject({ id, level: z.number().int().min(1) })),
  /** For a class built around what it wears. */
  gear: z.strictObject({
    /** Multiplies every bonus worn items give. */
    bonusMultiplier: positive,
    /** Whether worn items grant the Skills in abilities.json. */
    grantsSkills: z.boolean(),
  }).optional(),
});
export type ClassDef = z.infer<typeof classDef>;
export const classesFile = file({ classes: z.array(classDef) });

// --- Abilities ---
const statKey = z.enum(['str', 'def', 'int', 'mnd']);
export type StatKey = z.infer<typeof statKey>;
export const element = z.enum(['fire', 'frost', 'shock', 'hydro', 'darkness']);
const turns = z.number().int().positive();
const poison = { chance: share, turns, maxHpShare: share };

/** Who an effect reaches. "chosen" is the target picked with the command. "party" is living members only. */
export const effectTarget = z.enum(['chosen', 'self', 'random-enemy', 'all-enemies', 'party', 'other-party', 'party-and-ko']);
export type EffectTarget = z.infer<typeof effectTarget>;
const to = effectTarget;

export const damageEffect = z.strictObject({
  do: z.literal('damage'), to,
  formula: z.enum(['physical', 'spell', 'spellblade']),
  /** Which entry of combat.spellTierPower a spell uses. */
  tier: z.number().int().positive().optional(),
  multiplier: positive,
  /** For random-enemy: each hit picks its own target. */
  hits: z.number().int().positive().optional(),
  /** Whether Empower raises it. */
  empowered: z.boolean().optional(),
  /** What Fury adds: another hit on the same target if it survived, or twice as many random hits. */
  fury: z.enum(['second-hit', 'double-hits']).optional(),
  statDown: z.strictObject({ stats: z.array(statKey).min(1), share, turns }).optional(),
  poison: z.strictObject(poison).optional(),
  /** Heals the attacker for this share of the damage. */
  healShare: positive.optional(),
  /** What a physical hit attacks with, if not STR. The target still defends with DEF. */
  offense: z.enum(['higher-of-str-int', 'str-plus-int']).optional(),
  /** Counts the STR of the weapon in the main hand this many times in all. It is already in STR once. */
  weaponStrMultiplier: z.number().min(1).optional(),
  /** The share of the target's DEF that is ignored. */
  defIgnored: share.optional(),
  /** Multiplies the damage to a target with any condition on it. */
  afflictedMultiplier: positive.optional(),
  /** Loses this share of the hit again at the end of each round. */
  bleed: z.strictObject({ turns, damageShare: share }).optional(),
  slow: z.strictObject({ chance: share, turns, bossImmune: z.boolean().optional() }).optional(),
}).refine((e) => (e.formula === 'spell') === (e.tier !== undefined), 'a spell needs a tier and nothing else has one')
  .refine((e) => e.formula === 'physical' || (e.offense ?? e.weaponStrMultiplier ?? e.defIgnored) === undefined, 'only physical damage can change how STR and DEF count')
  .refine((e) => (e.to === 'random-enemy') === (e.hits !== undefined), 'random hits need a count and nothing else has one');
export type DamageEffect = z.infer<typeof damageEffect>;

export const effect = z.union([
  damageEffect,
  /** base + (level + INT) x intPower x roll + level x perLevel */
  z.strictObject({ do: z.literal('heal'), to, base: nonNegative, intPower: nonNegative, perLevel: nonNegative, rollMin: positive, rollMax: positive }),
  /** A share of the target's or the caster's maximum HP. Only with `revives` does it reach the KO'd. */
  z.strictObject({ do: z.literal('heal-share'), to, of: z.enum(['target', 'caster']), hpShare: share, revives: z.boolean().optional() }),
  z.strictObject({ do: z.literal('restore-mp'), to, share, min: nonNegative.optional(), max: positive.optional() }),
  z.strictObject({ do: z.literal('empower'), to, rank: z.number().int().min(1).max(3), turns }),
  z.strictObject({ do: z.literal('fury'), to, turns }),
  z.strictObject({ do: z.literal('lifelink'), to, turns, physicalDamageHealed: share }),
  z.strictObject({ do: z.literal('poison'), to, ...poison }),
  z.strictObject({ do: z.literal('slow'), to, chance: share, turns }),
  /** Ends conditions, oldest first. Without a count it ends all of them. */
  z.strictObject({ do: z.literal('cleanse'), to, removes: z.array(z.enum(['poison', 'slow', 'stat-down'])).min(1), count: z.number().int().positive().optional() }),
  z.strictObject({ do: z.literal('gauge'), to, amount: positive }),
  z.strictObject({ do: z.literal('challenge'), to: z.literal('chosen') }),
  /** Takes the form and acts in it at once. */
  z.strictObject({ do: z.literal('form'), form: id }),
  /** One random move of the form the user is in. Its ability can only be chosen in a form, and takes the form's priority. */
  z.strictObject({ do: z.literal('form-move') }),
  /** Uses every Skill the user's gear grants, for free. One that helps an ally picks the most wounded. */
  z.strictObject({ do: z.literal('use-skills') }),
]);
export type Effect = z.infer<typeof effect>;

export const auraEffect = z.strictObject({
  damageTaken: share.optional(),
  /** Raises a stat before the damage formula: 0.25 is +25%. */
  statIncrease: z.partialRecord(statKey, positive).optional(),
  /** Share of maximum MP restored at the end of each round. */
  mpShare: share.optional(),
  /** Share of all damage dealt that heals the attacker. */
  damageHealed: share.optional(),
});

export const ability = z.strictObject({
  id, name: z.string(),
  kind: z.enum(['command', 'spell', 'prayer', 'art', 'spellblade', 'rally', 'form', 'aura', 'special', 'form-move', 'skill']),
  /** What the player picks. Only enemy, ally, ko-ally and any-ally need a choice. The rest describe the reach. */
  target: z.enum(['enemy', 'all-enemies', 'random-enemies', 'ally', 'ko-ally', 'any-ally', 'party', 'self']),
  mpCost: nonNegative,
  priority: z.enum(['special', 'always-first', 'normal', 'always-last']),
  tier: z.number().int().positive().optional(),
  element: element.optional(),
  /** Takes hold when the command is chosen (or when Kitchen Sink gets to it) and lasts the round. */
  stance: z.enum(['rage', 'guard']).optional(),
  /** The plain Attack: a full limit gauge replaces it, and Challenge doubles it. */
  basicAttack: z.literal(true).optional(),
  aura: auraEffect.optional(),
  effects: z.array(effect),
}).refine((a) => (a.kind === 'aura') === (a.aura !== undefined), 'auras, and only auras, have an aura');
export type Ability = z.infer<typeof ability>;

export const form = z.strictObject({
  id, name: z.string(),
  /** Counts the turn of shifting. */
  actions: z.number().int().positive(),
  damageTaken: positive, damageDealt: positive,
  /** Multiplies Heal prayers on everyone else while this form is alive. */
  otherAlliesHealPrayers: positive.optional(),
  /** The priority of its turns after the first. */
  laterTurns: z.enum(['always-first', 'normal']).optional(),
  revivesAtRoundEndHp: z.number().int().positive().optional(),
  moves: z.array(z.strictObject({ move: id, chance: share })).min(1),
}).refine((f) => Math.abs(f.moves.reduce((sum, m) => sum + m.chance, 0) - 1) < 1e-9, 'move chances must add up to 1');
export type Form = z.infer<typeof form>;

/** One thing worn: an item in this slot that matches everything given. */
const wornItem = z.strictObject({ slot, category: z.union([weaponCategory, armorCategory, headCategory, offHandCategory]).optional(), family: weaponFamily.optional(), twoHanded: z.boolean().optional() });
/** Wearing all of these at once grants the Skill, to a class whose gear grants Skills. */
export const gearSkill = z.strictObject({ skill: id, worn: z.array(wornItem).min(1) });
export type GearSkill = z.infer<typeof gearSkill>;

export const abilitiesFile = file({
  /** Always available to a class that lists them. */
  commands: z.array(ability),
  /** Learned at a level. */
  abilities: z.array(ability),
  /** Granted by worn gear. */
  skills: z.array(ability), gearSkills: z.array(gearSkill),
  specials: z.array(ability), formMoves: z.array(ability), forms: z.array(form),
});

// --- Combat rules ---
export const combatRules = file({
  roll: z.strictObject({ min: positive, max: positive }).refine((r) => r.min <= r.max, 'min must not exceed max'),
  minDamage: z.number().int().nonnegative(),
  /**
   * Multiplies all HP, damage and healing at a wave: base + perWave x (wave - 1). Both sides get the same, so it changes the
   * size of the numbers and not the fights. Shares of maximum HP follow on their own.
   */
  numberScale: z.strictObject({ base: positive, perWave: nonNegative }),
  /** Multiplies (level + INT) before the roll, by spell tier. */
  spellTierPower: z.record(z.string().regex(/^\d$/), positive),
  orisonPower: positive,
  /** The poison that worn gear puts on an enemy. */
  gearPoison: z.strictObject({ turns: z.number().int().positive(), maxHpShare: share }),
  /** An orison also lowers stats. Its rank is the caster's level / levelsPerRank, from 1 to maxRank, and is also the turns it lasts. */
  orison: z.strictObject({ mpCost: nonNegative, levelsPerRank: positive, maxRank: z.number().int().positive(), baseStatDownShare: share, statDownSharePerRank: share }),
  heavyHit: z.strictObject({ offenseMultiplier: positive, defenseMultiplier: positive }),
  empowerMultiplier: z.tuple([positive, positive, positive]),
  rage: z.strictObject({ damageMultiplier: positive, damageTakenMultiplier: positive }),
  guardDamageTaken: share,
  /**
   * `bossRounds` is how many rounds a Challenge holds a boss, counting the round it is made in. Null is the whole fight.
   * `bossRepeat` says whether a boss whose Challenge has run out can be Challenged again.
   */
  challenge: z.strictObject({ damageTaken: share, attackDamage: positive, bossRounds: z.number().int().positive().nullable(), bossRepeat: z.boolean() }),
  /** What happens when a stat that is already lowered is lowered again. */
  statDownReapplied: z.strictObject({ party: z.enum(['keep', 'replace']), enemy: z.enum(['keep', 'replace']) }),
  furyAttacks: z.number().int().positive(),
  damageMultiplierCap: positive,
  limitGauge: z.strictObject({ perPercentHpLost: positive, killer: nonNegative, otherLivingMembers: nonNegative, max: positive }),
  /** Lower tiers act first. */
  priorityTiers: z.strictObject({ special: z.int(), alwaysFirst: z.int(), bossBreath: z.int(), normal: z.int(), alwaysLast: z.int(), slowed: z.int() }),
  /** Speed rolls are whole numbers from 0 to this minus 1. */
  speedRoll: z.number().int().positive(),
  bossBreathMaxHpShare: share,
  /** Whether a boss aims all the attacks of a round at one character, or picks afresh for each. */
  bossAttacksShareTarget: z.boolean(),
  /** The stats each element lowers. */
  elementStats: z.record(element, z.array(statKey).min(1)),
});
export type CombatRules = z.infer<typeof combatRules>;

// --- Enemies ---
/** base + perWave x (wave - 1) + perWorld x worlds completed, rounded. */
export const linearCurve = z.strictObject({ base: nonNegative, perWave: nonNegative, perWorld: nonNegative });
export type LinearCurve = z.infer<typeof linearCurve>;
export const archetypeId = z.enum(['weakling', 'bruiser', 'caster', 'support', 'boss']);
export type ArchetypeId = z.infer<typeof archetypeId>;
export const enemyArchetype = z.strictObject({
  id: archetypeId, name: z.string(), role: z.string(),
  /** Multiplies the HP curve, one number per world. Room for the buffs a party is expected to keep up by then. */
  hpByWorld: z.array(positive).min(1),
  /** Multiplies the finished damage of its attacks, heavy hits and orisons, one number per world. Shares of maximum HP, such as breath and poison, are left alone. */
  damageByWorld: z.array(positive).min(1),
  curves: z.strictObject({ hp: linearCurve, mp: linearCurve, str: linearCurve, def: linearCurve, int: linearCurve, mnd: linearCurve }),
});
export type EnemyArchetype = z.infer<typeof enemyArchetype>;
export const enemyDef = z.strictObject({
  id, name: z.string(), world: id, archetype: archetypeId,
  ability: z.strictObject({ name: z.string(), kind: z.enum(['heavy-hit', 'orison', 'breath']), chance: share, element: element.optional() }).optional(),
  /** What it is called as an Elite. */
  eliteName: z.string().optional(),
  /** Which of support.types this enemy is. */
  supportType: id.optional(),
}).refine((e) => (e.archetype === 'support') === (e.supportType !== undefined), 'supports, and only supports, have a supportType');
export type EnemyDef = z.infer<typeof enemyDef>;
/** An Elite is a base archetype with raised stats and more actions. It keeps the base's ability. */
export const eliteRules = z.strictObject({
  baseArchetypes: z.array(archetypeId).min(1),
  statMultiplier: positive,
  scales: z.array(z.enum(['maxHp', 'str', 'def', 'int', 'mnd'])).min(1),
  actions: z.number().int().positive(),
  /** How many of those actions may be the heavy hit or orison, by base archetype. */
  maxAbilityUses: z.partialRecord(archetypeId, z.number().int().nonnegative()),
}).refine((e) => e.baseArchetypes.every((b) => e.maxAbilityUses[b] !== undefined), 'every base archetype needs a maxAbilityUses');
export type EliteRules = z.infer<typeof eliteRules>;
/** On each action a Support casts its type's spell with this chance, and otherwise attacks. */
export const supportRules = z.strictObject({
  castChance: share,
  types: z.array(z.strictObject({
    id,
    cast: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('heal'), target: z.literal('most-wounded-ally'), maxHpShare: share, mpCost: nonNegative }),
      /** Uses the chance, turns and strength of an entry in abilities.json. */
      z.strictObject({ kind: z.literal('ability'), target: z.literal('party'), ability: id }),
    ]),
  })).min(1),
});
export const enemiesFile = file({ archetypes: z.array(enemyArchetype), elite: eliteRules, support: supportRules, enemies: z.array(enemyDef) });

// --- Waves ---
export const reward = z.enum(['consumable', 'gear']);
export const wavesFile = file({
  wavesPerWorld: z.number().int().positive(),
  worlds: z.array(z.strictObject({ id, name: z.string(), bossActions: z.number().int().positive() })).min(1),
  /** Non-boss waves in order. Letters: W weakling, B bruiser, C caster, S support, E elite bruiser, K elite caster. */
  compositions: z.array(z.string().regex(/^[WBCSEK]+$/).max(4)),
  rewards: z.strictObject({
    offers: z.number().int().positive(), gearWaves: z.array(wave), bossGearPicks: z.number().int().positive(), bossLookaheadWaves: nonNegative,
  }),
}).refine((w) => w.compositions.length === w.wavesPerWorld - 1, 'need one composition for each non-boss wave');

// --- Run rules: what happens between waves ---
/**
 * Shares of each character's own maximum. `hpShare` goes to the living, `reviveHpShare` brings back
 * the KO'd at that much HP, and `mpShare` goes to everyone standing afterwards.
 */
export const recovery = z.strictObject({ hpShare: share, mpShare: share, reviveHpShare: share }).partial();
export type Recovery = z.infer<typeof recovery>;
export const runFile = file({
  /**
   * A normal wave offers these, and the one picked takes effect at once. One with an `offerChance`
   * is only in that share of the offers. At least one must always be offered.
   */
  consumables: z.array(z.strictObject({ id, name: z.string(), restores: recovery, offerChance: share.optional() })).min(1)
    .refine((list) => list.some((c) => c.offerChance === undefined), 'one consumable must always be offered'),
  /** The share of the maximum HP and MP gained on a level-up that is also added to current HP and MP. */
  levelUp: z.strictObject({ hpGainRestored: share, mpGainRestored: share }),
  tent: z.strictObject({ restores: recovery, startWith: z.number().int().nonnegative(), perTavern: z.number().int().nonnegative(), max: z.number().int().positive() }),
  /** The stash persists between runs and is the party's bag during one. */
  stash: z.strictObject({ slots: z.number().int().positive() }),
  /** `victoryCamp`: after the last wave the stash opens once more, so worn gear can be put away before the run ends. */
  endOfRun: z.strictObject({ victoryCamp: z.boolean() }),
  /** When the game is written to storage: after every action, so a player who leaves comes back to the same moment, or only at the start of each wave and the end of a run. */
  autosave: z.enum(['wave-start', 'every-action']),
});

// --- Hits-to-kill targets ---
const perWorld = z.array(positive);
const band = z.strictObject({ min: share, max: share }).refine((b) => b.min < b.max, 'min must be below max');
export const attackKind = z.enum(['basic', 'heavy-hit', 'orison']);
export const targetsFile = file({
  /** Hits are plain, unbuffed, average-roll attacks by this class at level = wave with no gear. */
  referenceAttacker: id,
  tanks: z.array(id).min(1), casters: z.array(id).min(1),
  partyHitsToKill: z.record(archetypeId, perWorld),
  partyHitsTolerance: share,
  /** Share of maximum HP that one hit removes. Hits to KO is 1 / share. */
  enemyHitShare: z.array(z.strictObject({ archetype: archetypeId, attack: attackKind, tank: band, caster: band })),
  /** The parties the simulator plays, one class each for Red, Blue, Green and Yellow. */
  referenceParties: z.array(z.array(id).length(4)).min(1),
  /**
   * With no gear and the scripted player. `fullRun` is the share of runs that clear every wave.
   * `worldMin` is the least share of the parties entering a world that should clear it, and
   * `lastWorldMin` is the same for the final world, whose boss is meant to be the hardest.
   */
  clearRate: z.strictObject({ fullRun: band, worldMin: share, lastWorldMin: share }),
});

// --- Proficiency ---
export const proficiencyFile = file({
  classes: z.array(z.strictObject({
    class: id, weapons: z.array(weaponCategory), twoHanded: z.boolean(), dualWield: z.boolean(),
    offHand: z.array(offHandCategory), armor: z.array(armorCategory).min(1), head: z.array(headCategory).min(1),
  })),
  /** Share of an off-hand weapon's stats that count. It never adds an attack. */
  offHandWeaponStatShare: share,
});
export type Proficiency = z.infer<typeof proficiencyFile>['classes'][number];

// --- Items ---
const bonuses = z.strictObject({
  str: z.number().int(), def: z.number().int(), int: z.number().int(), mnd: z.number().int(), maxHp: z.number().int(), maxMp: z.number().int(),
}).partial();
export const passive = z.strictObject({
  kind: z.enum([
    'limit-gauge-gain', 'start-wave-gauge', 'poison-on-hit', 'heal-on-kill', 'mp-on-kill', 'end-of-round-hp', 'end-of-round-mp',
    'element-damage-taken', 'healing-done', 'heavy-hit-taken', 'debuff-immunity', 'mp-cost', 'physical-damage', 'spell-damage', 'boss-damage',
    // These change a rule instead of a number, and belong to orange items.
    'safe-rage', 'always-fury', 'lone-target-spells', 'guard-draws-attacks', 'survive-once', 'shared-healing',
  ]),
  amount: z.number(),
  element: element.optional(),
});
export type Passive = z.infer<typeof passive>;
/** Item tiers, worst to best, named for the color of the item's name. Green items are not in the data file: they are made from a white item and an aspect. */
export const RARITIES = ['white', 'green', 'blue', 'purple', 'orange'] as const;
export const rarity = z.enum(RARITIES);
export type Rarity = z.infer<typeof rarity>;
const common = {
  id, name: z.string().min(3),
  rarity,
  band: z.tuple([wave, wave]).refine(([a, b]) => a < b, 'band must run from low to high'),
  bonuses: bonuses.refine((b) => Object.keys(b).length > 0, 'an item needs at least one bonus'),
  passives: z.array(passive).min(1).optional(),
  /** Given out to fill an empty slot. Never offered, stashed or dropped: it is gone once taken off. */
  starter: z.literal(true).optional(),
};
export const item = z.discriminatedUnion('slot', [
  z.strictObject({ slot: z.literal('mainHand'), category: weaponCategory, family: weaponFamily, twoHanded: z.boolean(), ...common }),
  z.strictObject({ slot: z.literal('offHand'), category: offHandCategory, ...common }),
  z.strictObject({ slot: z.literal('armor'), category: armorCategory, ...common }),
  z.strictObject({ slot: z.literal('head'), category: headCategory, ...common }),
]).refine((i) => { const n = i.passives?.length ?? 0; return { white: n === 0, green: n === 0, blue: n === 1, purple: n === 1 || n === 2, orange: n > 0 }[i.rarity]; }, 'white and green items have no passive, blue items have one, purple items one or two, and orange items at least one');
export type Item = z.infer<typeof item>;
export const aspect = z.strictObject({ id, name: z.string().startsWith('of '), stats: z.array(z.enum(['str', 'def', 'int', 'mnd', 'maxHp', 'maxMp'])).min(1).max(2) });
export type Aspect = z.infer<typeof aspect>;
/** How likely each tier is, against the others in the row. */
const tierWeights = z.strictObject({ white: nonNegative, green: nonNegative, blue: nonNegative, purple: nonNegative, orange: nonNegative });
export const itemsFile = file({
  /** Bonus points an item may spend: base + perWave x middle of its band, times the slot's share. */
  budget: z.strictObject({
    base: nonNegative, perWave: positive, tolerance: share,
    slotShare: z.strictObject({ mainHand: positive, twoHanded: positive, shield: positive, focus: positive, light: positive, medium: positive, heavy: positive, head: positive }),
    /** How much maximum HP or MP costs one point. */
    hpPerPoint: positive, mpPerPoint: positive,
    /** Multiplies the points, by tier. Green items get theirs from `greens`. */
    rarityShare: z.strictObject({ white: positive, blue: positive, purple: positive, orange: positive }),
  }),
  /** An aspect is worth base + perWave x the wave it drops at, times the slot's share, split evenly between its stats. */
  greens: z.strictObject({ base: nonNegative, perWave: nonNegative }),
  aspects: z.array(aspect).min(1),
  /** The tier of each item offered, one row per world: on gear waves, and after a boss. `orangePerRun` is how many orange items a run may offer. */
  drops: z.strictObject({ normal: z.array(tierWeights), boss: z.array(tierWeights), orangePerRun: z.number().int().nonnegative() }),
  items: z.array(item.refine((i) => i.rarity !== 'green', 'green items are made from aspects')),
  /** Items that no longer exist, and what a save holding one gets instead. */
  retired: z.record(id, id),
});
