/** Every sentence that names a number. All of it is built from the game data, so it cannot disagree with the engine. */
import type { Ability, DamageEffect, Effect, Form, GearSkill, Item, Passive, Rarity, StatKey } from '../data/schema';
import { find, type Content } from '../engine/content';
import type { Bonuses, Slot } from '../engine/gear';
import { itemOf } from '../engine/items';
import { worldOfWave } from '../engine/stats';
import type { Enemy, PartyMember, Status } from '../engine/types';

const tidy = (n: number): string => String(Number(n.toFixed(2)));
export const percent = (share: number): string => `${tidy(share * 100)}%`;
export const times = (n: number): string => `${tidy(n)} times`;
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const list = (words: readonly string[], joiner = 'and'): string => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} ${joiner} ${words.at(-1)}`);
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const statName = (stat: StatKey): string => stat.toUpperCase();
/** A status with N turns covers the round it lands in and N more. */
const lasting = (turns: number): string => `for this round and ${turns} more`;

export const SLOT_NAMES: Record<Slot, string> = { mainHand: 'Main Hand', offHand: 'Off Hand', armor: 'Armor', head: 'Head' };
export const GROUP_NAMES: Partial<Record<Ability['kind'], string>> = { spell: 'Spells', prayer: 'Prayers', art: 'Arts', spellblade: 'Spellblades', form: 'Shift', aura: 'Auras', skill: 'Skills' };

// --- Names ---

export const worldAt = (content: Content, wave: number) => content.waves.worlds[worldOfWave(Math.max(1, wave), content.waves.wavesPerWorld)] ?? content.waves.worlds[0]!;
export const waveInWorld = (content: Content, wave: number): number => ((wave - 1) % content.waves.wavesPerWorld) + 1;
export const className = (content: Content, classId: string): string => find(content.classes, classId).name;
export const itemName = (content: Content, id: string): string => itemOf(content, id).name;
/** Gives each enemy a name of its own: two Rats become Rat A and Rat B. */
export function enemyNames(content: Content, enemies: readonly Enemy[]): Record<string, string> {
  const plain = (e: Enemy): string => { const def = find(content.enemies, e.enemyId); return e.elite ? def.eliteName ?? `Elite ${def.name}` : def.name; };
  const seen: Record<string, number> = {};
  return Object.fromEntries(enemies.map((e) => {
    const name = plain(e), twins = enemies.filter((o) => plain(o) === name).length;
    const letter = String.fromCharCode(65 + (seen[name] = (seen[name] ?? -1) + 1));
    return [e.id, twins > 1 ? `${name} ${letter}` : name];
  }));
}

// --- Abilities ---

const CONDITIONS = { poison: 'poison', slow: 'Slow', 'stat-down': 'lowered stats' } as const;

function reach(ability: Ability, to: DamageEffect['to']): string {
  switch (to) {
    case 'chosen': return { enemy: 'one enemy', ally: 'one ally', 'ko-ally': "one KO'd ally", 'any-ally': "one ally, KO'd or not" }[ability.target as 'enemy'] ?? 'the target';
    case 'self': return 'the user';
    case 'random-enemy': return 'a random enemy';
    case 'all-enemies': return 'every enemy';
    case 'party': return 'every living ally';
    case 'other-party': return 'every other living ally';
    case 'party-and-ko': return "the whole party, KO'd members included";
  }
}

function damageText(content: Content, ability: Ability, e: DamageEffect): string {
  const kind = { physical: e.offense ? `physical damage from ${{ 'higher-of-str-int': 'STR or INT, whichever is higher', 'str-plus-int': 'STR and INT together' }[e.offense]}` : 'physical damage', spell: 'magic damage', spellblade: 'damage from STR and INT together' }[e.formula];
  const scale = ability.stance === 'rage' ? content.combat.rage.damageMultiplier * e.multiplier : e.multiplier;
  const power = [e.tier === undefined ? '' : `power ${tidy(content.combat.spellTierPower[String(e.tier)] ?? 0)}`, scale === 1 ? '' : `${times(scale)} the damage`].filter(Boolean).join(', ');
  const parts = [
    (e.hits ?? 1) > 1 ? `${e.hits} hits on random enemies, each ${kind}${power && ` (${power})`}.` : `${capital(kind)} to ${reach(ability, e.to)}${power && ` (${power})`}.`,
  ];
  if (e.statDown) parts.push(`Lowers ${list(e.statDown.stats.map(statName))} by ${percent(e.statDown.share)} ${lasting(e.statDown.turns)}.`);
  if (e.poison) parts.push(`${e.poison.chance < 1 ? `${percent(e.poison.chance)} chance to poison` : 'Always poisons'}: ${percent(e.poison.maxHpShare)} of maximum HP a round, ${plural(e.poison.turns, 'time')}.`);
  if (e.weaponStrMultiplier !== undefined) parts.push(`Counts the weapon's STR ${times(e.weaponStrMultiplier)}.`);
  if (e.defIgnored !== undefined) parts.push(`Ignores ${percent(e.defIgnored)} of the target's DEF.`);
  if (e.afflictedMultiplier !== undefined) parts.push(`${capital(times(e.afflictedMultiplier))} that against a target with any condition.`);
  if (e.bleed) parts.push(`The target bleeds for ${percent(e.bleed.damageShare)} of the damage each round, ${plural(e.bleed.turns, 'time')}.`);
  if (e.slow) parts.push(`${e.slow.chance < 1 ? `${percent(e.slow.chance)} chance to Slow` : 'Slows'} the target ${lasting(e.slow.turns)}.${e.slow.bossImmune ? ' Bosses are immune to the Slow.' : ''}`);
  if (e.healShare !== undefined) parts.push(`Heals the user for ${percent(e.healShare)} of the damage.`);
  return parts.join(' ');
}

function effectText(content: Content, ability: Ability, e: Effect): string {
  if (e.do === 'form') return formText(content, find(content.forms, e.form));
  if (e.do === 'form-move') return 'One random move of the current form.';
  if (e.do === 'damage') return damageText(content, ability, e);
  if (e.do === 'use-skills') return "Uses every Skill the user's gear grants, one after another, for free. Attacks aim at the chosen enemy, and help goes to the most wounded ally.";
  const who = reach(ability, e.to);
  switch (e.do) {
    case 'heal': return `Heals ${who}. Grows with INT and level.`;
    case 'heal-share': return e.revives && e.to === 'chosen' && ability.target === 'ko-ally' ? `Revives ${who} with ${percent(e.hpShare)} HP.`
      : `Restores ${percent(e.hpShare)} of ${e.of === 'caster' ? "the user's maximum HP" : 'maximum HP'} to ${who}${e.revives ? ', reviving the fallen' : ''}.`;
    case 'restore-mp': return `Restores ${percent(e.share)} of maximum MP to ${who}${e.min !== undefined ? `, at least ${e.min}` : ''}${e.max !== undefined ? ` and at most ${e.max}` : ''}.`;
    case 'empower': return `Empower ${e.rank} on ${who}: ${times(content.combat.empowerMultiplier[e.rank - 1] ?? 1)} damage from physical attacks and Specials, ${lasting(e.turns)}.`;
    case 'fury': return `Fury on ${who}: single-target physical attacks hit ${plural(content.combat.furyAttacks, 'time')}, ${lasting(e.turns)}.`;
    case 'lifelink': return `Lifelink on ${who}: heals ${percent(e.physicalDamageHealed)} of physical damage dealt, ${lasting(e.turns)}.`;
    case 'poison': return `${percent(e.chance)} chance to poison ${who}: ${percent(e.maxHpShare)} of maximum HP a round, ${plural(e.turns, 'time')}.`;
    case 'slow': return `${percent(e.chance)} chance to Slow ${who}: they act after everyone else ${lasting(e.turns)}.`;
    case 'cleanse': return e.count === 1 ? `Ends the oldest condition on ${who} (${list(e.removes.map((c) => CONDITIONS[c]), 'or')}).` : `Ends ${list(e.removes.map((c) => CONDITIONS[c]))} on ${who}.`;
    case 'gauge': return `Adds ${e.amount}% to the limit gauge of ${who}.`;
    case 'challenge': {
      const c = content.combat.challenge;
      return `The enemy's attacks and heavy hits turn to the user and do ${percent(c.damageTaken)} damage. The user's Attack does ${times(c.attackDamage)} the damage to it. Area magic and breath are not drawn. Lasts until either falls or another enemy is Challenged${c.bossRounds === null ? '' : `, or for ${plural(c.bossRounds, 'round')} on a boss`}.`;
    }
  }
}

function auraText(a: NonNullable<Ability['aura']>): string {
  const parts: string[] = [];
  if (a.damageTaken !== undefined) parts.push(`the party takes ${percent(1 - a.damageTaken)} less damage`);
  const raised = Object.entries(a.statIncrease ?? {}) as [StatKey, number][];
  for (const amount of new Set(raised.map(([, n]) => n))) parts.push(`the party's ${list(raised.filter(([, n]) => n === amount).map(([s]) => statName(s)))} rise by ${percent(amount)}`);
  if (a.mpShare !== undefined) parts.push(`${percent(a.mpShare)} of maximum MP returns each round`);
  if (a.damageHealed !== undefined) parts.push(`the party heals ${percent(a.damageHealed)} of the damage it deals`);
  return `While it is up, ${list(parts)}. It stays up for free until the user falls or switches.`;
}

function formText(content: Content, f: Form): string {
  const parts = [`Lasts ${plural(f.actions, 'turn')} and acts at once. Each later turn is Feral, another Shift or a ready Special.`];
  if (f.damageTaken !== 1) parts.push(`Takes ${times(f.damageTaken)} the damage.`);
  if (f.damageDealt !== 1) parts.push(`Deals ${times(f.damageDealt)} the damage.`);
  if (f.otherAlliesHealPrayers) parts.push(`Heal prayers on other allies are ${times(f.otherAlliesHealPrayers)} as strong.`);
  if (f.laterTurns === 'always-first') parts.push('Its later turns always come first.');
  if (f.revivesAtRoundEndHp) parts.push(`Revives fallen allies with ${f.revivesAtRoundEndHp} HP at the end of each round.`);
  parts.push(movesText(content, f));
  return parts.join(' ');
}

/** What a form may do on a turn, for Shift and for Feral. */
export const movesText = (content: Content, f: Form): string => `Uses ${list(f.moves.map((m) => `${find(content.actions, m.move).name} (${percent(m.chance)})`), 'or')}.`;

export function abilityText(content: Content, ability: Ability): string {
  // Blows that are all alike are told once.
  const [first, ...rest] = ability.effects, alike = rest.length > 0 && rest.every((e) => JSON.stringify(e) === JSON.stringify(first));
  const parts = alike ? [`${plural(ability.effects.length, 'hit')}, each:`, effectText(content, ability, first!)] : ability.effects.map((e) => effectText(content, ability, e));
  if (ability.aura) parts.push(auraText(ability.aura));
  if (ability.stance === 'rage') parts.push(`The user takes ${times(content.combat.rage.damageTakenMultiplier)} the damage for the whole round.`);
  if (ability.stance === 'guard') parts.push(`The user takes ${percent(content.combat.guardDamageTaken)} damage for the whole round, magic included.`);
  if (ability.priority === 'always-first') parts.push('Always acts first.');
  if (ability.priority === 'always-last') parts.push('Always acts last.');
  return parts.join(' ');
}

// --- Statuses ---

export interface Badge { short: string; text: string; tone: 'good' | 'bad' }
const left = (turns: number): string => (turns > 0 ? `${plural(turns, 'round')} left after this one` : 'ends this round');

export function statusBadge(content: Content, s: Status): Badge {
  switch (s.type) {
    case 'empower': return { short: `EMP${s.rank}`, tone: 'good', text: `Empower ${s.rank}: ${times(content.combat.empowerMultiplier[s.rank - 1] ?? 1)} damage. ${capital(left(s.turns))}` };
    case 'fury': return { short: 'FURY', tone: 'good', text: `Fury: attacks hit ${plural(content.combat.furyAttacks, 'time')}. ${capital(left(s.turns))}` };
    case 'lifelink': return { short: 'LINK', tone: 'good', text: `Lifelink: heals ${percent(s.share)} of physical damage dealt. ${capital(left(s.turns))}` };
    case 'poison': return { short: 'PSN', tone: 'bad', text: `Poison: loses ${percent(s.maxHpShare)} of maximum HP a round, ${plural(s.turns, 'more time')}` };
    case 'bleed': return { short: 'BLD', tone: 'bad', text: `Bleeding: loses ${s.amount} HP a round, ${plural(s.turns, 'more time')}` };
    case 'slow': return { short: 'SLOW', tone: 'bad', text: `Slow: acts last. ${capital(left(s.turns))}` };
    case 'stat-down': return { short: `${statName(s.stat)}↓`, tone: 'bad', text: `${statName(s.stat)} lowered by ${percent(s.share)}. ${capital(left(s.turns))}` };
  }
}

export function memberBadges(content: Content, m: PartyMember): Badge[] {
  const out: Badge[] = m.statuses.map((s) => statusBadge(content, s));
  if (m.aura) { const a = find(content.actions, m.aura); out.unshift({ short: a.name, tone: 'good', text: `${a.name}: ${abilityText(content, a)}` }); }
  if (m.form) out.unshift({ short: find(content.forms, m.form.id).name, tone: 'good', text: `${find(content.forms, m.form.id).name}, ${plural(m.form.actionsLeft, 'more turn')}` });
  if (m.stance) { const a = content.actions.find((x) => x.stance === m.stance); out.unshift({ short: capital(m.stance), tone: m.stance === 'rage' ? 'bad' : 'good', text: a ? abilityText(content, a) : m.stance }); }
  return out;
}

// --- Items and recovery ---

const BONUS_NAMES: Record<keyof Bonuses, string> = { str: 'STR', def: 'DEF', int: 'INT', mnd: 'MND', maxHp: 'HP', maxMp: 'MP' };
const signed = (n: number): string => (n < 0 ? `−${-n}` : `+${n}`);
export function bonusText(bonuses: Partial<Record<keyof Bonuses, number | undefined>>): string {
  return (Object.keys(BONUS_NAMES) as (keyof Bonuses)[]).filter((k) => bonuses[k]).map((k) => `${BONUS_NAMES[k]} ${signed(bonuses[k] ?? 0)}`).join(', ');
}
/** What changes between two versions of a character, for a gear preview. */
export function statChange(before: PartyMember, after: PartyMember): string {
  return bonusText(Object.fromEntries((Object.keys(BONUS_NAMES) as (keyof Bonuses)[]).map((k) => [k, after[k] - before[k]]))) || 'no change';
}

export function itemKind(item: Item): string {
  switch (item.slot) {
    case 'mainHand': return `${capital(item.category)} weapon (${item.family}), ${item.twoHanded ? 'two-handed' : 'one-handed'}`;
    case 'offHand': return `Off hand: ${item.category}`;
    case 'armor': return `${capital(item.category)} armor`;
    case 'head': return `Head: ${item.category}`;
  }
}

/** What has to be worn for a Skill, in words. */
export function wornText(g: GearSkill): string {
  return list(g.worn.map((w) => {
    const hands = w.twoHanded === undefined ? '' : w.twoHanded ? 'two-handed ' : 'one-handed ';
    if (w.slot === 'mainHand') return `${hands}${w.family ?? 'weapon'}`;
    if (w.slot === 'offHand') return w.category ?? 'second weapon';
    return w.slot === 'armor' ? `${w.category} armor` : w.category ?? 'headgear';
  }), 'with a').replace(/^./, (c) => c.toUpperCase());
}
/** The names of these Skills. */
export const skillNames = (content: Content, ids: readonly string[]): string => list(ids.map((id) => find(content.actions, id).name));

export function passiveText(p: Passive): string {
  const n = percent(Math.abs(p.amount));
  switch (p.kind) {
    case 'limit-gauge-gain': return `Limit gauge fills ${n} faster`;
    case 'start-wave-gauge': return `Limit gauge gains ${n} at the start of a wave`;
    case 'poison-on-hit': return `${n} chance to poison with each physical hit`;
    case 'heal-on-kill': return `Restores ${n} HP on a kill`;
    case 'mp-on-kill': return `Restores ${n} MP on a kill`;
    case 'end-of-round-hp': return `Restores ${n} HP each round`;
    case 'end-of-round-mp': return `Restores ${n} MP each round`;
    case 'element-damage-taken': return `Takes ${n} less ${p.element ?? 'elemental'} damage`;
    case 'healing-done': return `Heal Prayers and healing Skills are ${n} stronger`;
    case 'heavy-hit-taken': return `Takes ${n} less damage from heavy hits`;
    case 'debuff-immunity': return 'Immune to conditions';
    case 'mp-cost': return `Abilities cost ${n} less MP`;
    case 'physical-damage': return `Physical attacks and Spellblades do ${n} more damage`;
    case 'spell-damage': return `Spells do ${n} more damage`;
    case 'boss-damage': return `Does ${n} more damage to bosses`;
    case 'safe-rage': return 'Rage no longer makes you take more damage';
    case 'always-fury': return 'You always have Fury: single-target physical attacks hit twice';
    case 'lone-target-spells': return `Spells do ${n} more damage while only one enemy is standing`;
    case 'guard-draws-attacks': return 'While you Guard, every enemy attack and heavy hit turns to you, unless that enemy is Challenged';
    case 'survive-once': return `Once a wave, a blow that would KO you leaves you with ${n} HP instead`;
    case 'shared-healing': return `When you heal one ally, every other ally gets ${n} of it too`;
  }
}

export const TIER_NAMES: Record<Rarity, string> = { white: 'Basic', green: 'Enhanced', blue: 'Rare', purple: 'Epic', orange: 'Legendary' };

export function recoveryText(r: Content['run']['tent']['restores']): string {
  const parts: string[] = [];
  if (r.reviveHpShare) parts.push(`revives everyone who is KO'd with ${percent(r.reviveHpShare)} HP`);
  if (r.hpShare && r.hpShare === r.mpShare) return `${capital(list([...parts, `restores ${percent(r.hpShare)} of maximum HP and MP to the living`]))}.`;
  if (r.hpShare) parts.push(`restores ${percent(r.hpShare)} of maximum HP to the living`);
  if (r.mpShare) parts.push(`restores ${percent(r.mpShare)} of maximum MP to the living`);
  return `${capital(list(parts))}.`;
}

/** What pitching a Tent does. */
export const tentText = (content: Content): string => {
  const { restores } = content.run.tent;
  return `Pitching a Tent opens the stash. ${recoveryText(restores).replace(/^./, (c) => `It ${c.toLowerCase()}`)}${restores.reviveHpShare ? '' : ' It does not revive anyone.'}`;
};
