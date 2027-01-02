import type { Ability, DamageEffect, Effect, EffectTarget, Form, Passive, StatKey } from '../data/schema';
import { find, roundClean, type Content } from './content';
import { passiveSum } from './items';
import { numberScale, worldOfWave } from './stats';
import { heavyHitDamage, magicDamage, physicalDamage, spellbladeDamage } from './damage';
import type { Rng } from './rng';
import type { Actor, BattleEvent, BattleState, DamageKind, Enemy, PartyMember, Status } from './types';

/** One round being resolved. It works on its own copy of the state. */
export interface Round {
  readonly content: Content;
  readonly state: BattleState;
  readonly rng: Rng;
  readonly events: BattleEvent[];
}

export const alive = (a: Actor): boolean => a.hp > 0;
export const livingParty = (r: Round): PartyMember[] => r.state.party.filter(alive);
export const livingEnemies = (r: Round): Enemy[] => r.state.enemies.filter(alive);
export const actorById = (state: BattleState, id: string): Actor | undefined => [...state.party, ...state.enemies].find((a) => a.id === id);

const statusOf = <T extends Status['type']>(actor: Actor, type: T): Extract<Status, { type: T }> | undefined =>
  actor.statuses.find((s): s is Extract<Status, { type: T }> => s.type === type);
export const isSlowed = (actor: Actor): boolean => statusOf(actor, 'slow') !== undefined;
const HARMFUL: ReadonlySet<Status['type']> = new Set(['poison', 'slow', 'bleed', 'stat-down']);
/** Whether anything harmful is on the actor. */
const afflicted = (actor: Actor): boolean => actor.statuses.some((s) => HARMFUL.has(s.type));
export const formOf = (content: Content, actor: Actor): Form | undefined =>
  actor.side === 'party' && actor.form ? find(content.forms, actor.form.id) : undefined;

/** What an actor's worn gear adds up to for one kind of passive. Enemies wear nothing. */
export const worn = (actor: Actor | null, kind: Passive['kind'], element?: string): number =>
  actor?.side === 'party' ? passiveSum(actor.kit?.passives, kind, element) : 0;
/** What gear leaves of a kind of damage taken, never less than nothing. */
const wornShield = (actor: Actor, kind: Passive['kind'], element?: string): number => Math.max(0, 1 + worn(actor, kind, element));
const isBoss = (r: Round, actor: Actor): boolean => actor.side === 'enemy' && find(r.content.enemies, actor.enemyId).archetype === 'boss';
/** What an ability costs this character, with what they wear. Anything that costs MP costs at least 1. */
export const mpCostFor = (member: PartyMember, ability: Ability): number =>
  ability.mpCost > 0 ? Math.max(1, roundClean(ability.mpCost * Math.max(0, 1 + worn(member, 'mp-cost')))) : 0;

// --- Stats ---

/** The Auras that are up. Two characters running the same one count once. */
function activeAuras(r: Round) {
  const ids = new Set(livingParty(r).flatMap((p) => (p.aura === null ? [] : [p.aura])));
  return [...ids].map((id) => find(r.content.actions, id).aura ?? {});
}

/** `extra` is added to the plain stat. Auras raise the stat first. A stat drop then takes its share of the raised value, rounded up. */
export function currentStat(r: Round, actor: Actor, stat: StatKey, extra = 0): number {
  const raise = actor.side === 'party' ? activeAuras(r).reduce((sum, a) => sum + (a.statIncrease?.[stat] ?? 0), 0) : 0;
  const raised = roundClean((actor[stat] + extra) * (1 + raise));
  const drop = actor.statuses.find((s) => s.type === 'stat-down' && s.stat === stat);
  return drop?.type === 'stat-down' ? raised - Math.ceil(Number((raised * drop.share).toFixed(6))) : raised;
}

const fighting = (r: Round, a: Actor) => ({ level: a.level, str: currentStat(r, a, 'str'), def: currentStat(r, a, 'def'), int: currentStat(r, a, 'int'), mnd: currentStat(r, a, 'mnd') });
const damageRoll = (r: Round): number => r.rng.range(r.content.combat.roll.min, r.content.combat.roll.max);

/** Turns a formula's result into HP at this wave. Shares of maximum HP never need it. */
const sizeNow = (r: Round): number => numberScale(r.content.combat, r.state.wave);

// --- Gauge, MP, HP ---

function addGauge(r: Round, member: PartyMember, amount: number): void {
  const gauge = Math.min(r.content.combat.limitGauge.max, member.gauge + amount * (1 + worn(member, 'limit-gauge-gain')));
  if (!alive(member) || gauge === member.gauge) return;
  member.gauge = gauge;
  r.events.push({ type: 'gauge', target: member.id, gauge });
}

export function changeMp(r: Round, actor: Actor, change: number): void {
  const mp = Math.max(0, Math.min(actor.maxMp, actor.mp + change));
  if (mp === actor.mp) return;
  r.events.push({ type: 'mp', target: actor.id, change: mp - actor.mp, mp });
  actor.mp = mp;
}

/** Brings back a KO'd target only when `revives` is set. */
export function heal(r: Round, source: Actor | null, target: Actor, amount: number, revives = false): void {
  const revived = !alive(target);
  if (revived && !revives) return;
  const hp = Math.min(target.maxHp, target.hp + (revived ? Math.max(1, amount) : amount));
  if (hp <= target.hp) return;
  r.events.push({ type: 'heal', source: source?.id ?? null, target: target.id, amount: hp - target.hp, revived, hp });
  target.hp = hp;
}

export function setChallenge(r: Round, member: PartyMember, target: string | null): void {
  if (member.challenge === target) return;
  member.challenge = target;
  r.events.push({ type: 'challenge', actor: member.id, target });
}

export function setStance(r: Round, member: PartyMember, stance: PartyMember['stance']): void {
  if (member.stance === stance) return;
  member.stance = stance;
  r.events.push({ type: 'stance', actor: member.id, stance });
}

export function setForm(r: Round, member: PartyMember, form: PartyMember['form']): void {
  if (!form && !member.form) return;
  member.form = form;
  r.events.push({ type: 'form', actor: member.id, form: form?.id ?? null, actionsLeft: form?.actionsLeft ?? 0 });
}

export function setAura(r: Round, member: PartyMember, aura: string | null): void {
  if (member.aura === aura) return;
  member.aura = aura;
  r.events.push({ type: 'aura', actor: member.id, aura });
}

function endStatus(r: Round, actor: Actor, status: Status): void {
  actor.statuses = actor.statuses.filter((s) => s !== status);
  r.events.push({ type: 'status-end', target: actor.id, status: status.type, ...(status.type === 'stat-down' && { stat: status.stat }) });
}

/** The killer is credited on the limit gauge. Poison has no killer. */
function knockOut(r: Round, target: Actor, killer: Actor | null): void {
  r.events.push({ type: 'ko', target: target.id, by: killer?.id ?? null });
  for (const status of [...target.statuses]) endStatus(r, target, status);
  if (target.side === 'party') {
    setStance(r, target, null);
    setForm(r, target, null);
    setAura(r, target, null);
    setChallenge(r, target, null);
    if (target.gauge > 0) { target.gauge = 0; r.events.push({ type: 'gauge', target: target.id, gauge: 0 }); }
    return;
  }
  for (const member of r.state.party) if (member.challenge === target.id) setChallenge(r, member, null);
  if (killer?.side !== 'party') return;
  const { limitGauge } = r.content.combat;
  if (alive(killer)) {
    const hp = worn(killer, 'heal-on-kill'), mp = worn(killer, 'mp-on-kill');
    if (hp > 0) heal(r, killer, killer, roundClean(killer.maxHp * hp));
    if (mp > 0) changeMp(r, killer, roundClean(killer.maxMp * mp));
  }
  for (const member of livingParty(r)) addGauge(r, member, member === killer ? limitGauge.killer : limitGauge.otherLivingMembers);
}

/** Everything that scales the damage a target takes, multiplied together. Applies to poison and breath too. */
function damageTaken(r: Round, target: Actor): number {
  if (target.side === 'enemy') return 1;
  const { rage, guardDamageTaken } = r.content.combat;
  const stance = target.stance === 'rage' ? (worn(target, 'safe-rage') > 0 ? 1 : rage.damageTakenMultiplier) : target.stance === 'guard' ? guardDamageTaken : 1;
  return activeAuras(r).reduce((product, a) => product * (a.damageTaken ?? 1), stance * (formOf(r.content, target)?.damageTaken ?? 1));
}

/**
 * Takes damage off a target. `base` is the finished formula and `scale` everything the attacker
 * adds. All multipliers are applied together and rounded once, and a hit always does at least the minimum.
 */
function hurt(r: Round, source: Actor | null, target: Actor, base: number, scale: number, kind: DamageKind): number {
  const amount = Math.max(r.content.combat.minDamage, roundClean(base * scale * damageTaken(r, target)));
  target.hp = Math.max(0, target.hp - amount);
  r.events.push({ type: 'damage', source: source?.id ?? null, target: target.id, amount, kind, hp: target.hp });
  const rescue = alive(target) || target.side !== 'party' || target.survived ? 0 : worn(target, 'survive-once');
  if (rescue > 0 && target.side === 'party') {
    target.survived = true;
    heal(r, null, target, roundClean(target.maxHp * rescue), true);
  } else if (!alive(target)) knockOut(r, target, source);
  else if (target.side === 'party') addGauge(r, target, (amount / target.maxHp) * 100 * r.content.combat.limitGauge.perPercentHpLost);
  return amount;
}

const poisonTick = (r: Round, target: Actor, maxHpShare: number): number => hurt(r, null, target, target.maxHp * maxHpShare, 1, 'poison');

// --- Statuses ---

/** Poison and Slow do not stack or refresh. A new bleed replaces the old one and keeps the larger amount. Empower keeps the higher rank. Fury and Lifelink refresh. */
function addStatus(r: Round, target: Actor, status: Status): void {
  if (!alive(target)) return;
  if (HARMFUL.has(status.type) && worn(target, 'debuff-immunity') > 0) { r.events.push({ type: 'resisted', target: target.id, status: status.type }); return; }
  const same = target.statuses.find((s) => s.type === status.type && (s.type !== 'stat-down' || status.type !== 'stat-down' || s.stat === status.stat));
  if (same) {
    const refused = status.type === 'poison' || status.type === 'slow'
      || (status.type === 'stat-down' && r.content.combat.statDownReapplied[target.side] === 'keep')
      || (status.type === 'empower' && same.type === 'empower' && same.rank > status.rank);
    if (refused) { r.events.push({ type: 'resisted', target: target.id, status: status.type }); return; }
    if (status.type === 'bleed' && same.type === 'bleed') status = { ...status, amount: Math.max(status.amount, same.amount) };
    target.statuses = target.statuses.filter((s) => s !== same);
  }
  // The list stays in order of age, which Restore relies on.
  target.statuses.push(status);
  r.events.push({ type: 'status', target: target.id, status: { ...status } });
}

function tryStatus(r: Round, target: Actor, chance: number, status: Status): void {
  if (!alive(target)) return;
  if (r.rng.chance(chance)) addStatus(r, target, status);
  else r.events.push({ type: 'resisted', target: target.id, status: status.type });
}

export function tickStatuses(r: Round, actor: Actor): void {
  let poison: number | undefined, bleed: number | undefined;
  for (const status of [...actor.statuses]) {
    status.turns--;
    if (status.turns < 0) endStatus(r, actor, status);
    else if (status.type === 'poison') poison = status.maxHpShare;
    else if (status.type === 'bleed') bleed = status.amount;
  }
  if (poison !== undefined) poisonTick(r, actor, poison);
  if (bleed !== undefined && alive(actor)) hurt(r, null, actor, bleed, 1, 'bleed');
}

// --- Hits by the party ---

/** Empower and Rage share a cap. The rest sits outside it. A second hit from Fury never gets Rage. */
function offense(r: Round, attacker: PartyMember, target: Actor, effect: DamageEffect, furyHit: boolean, basicAttack: boolean): number {
  const { combat } = r.content;
  const rank = effect.empowered ? statusOf(attacker, 'empower')?.rank : undefined;
  const empower = rank === undefined ? 1 : combat.empowerMultiplier[rank - 1] ?? 1;
  const rage = attacker.stance === 'rage' && !furyHit ? combat.rage.damageMultiplier : 1;
  const challenge = basicAttack && attacker.challenge === target.id ? combat.challenge.attackDamage : 1;
  const opening = effect.afflictedMultiplier !== undefined && afflicted(target) ? effect.afflictedMultiplier : 1;
  // Bonuses from gear add up with each other, and sit outside the cap.
  const lone = effect.formula === 'spell' && livingEnemies(r).length === 1 ? worn(attacker, 'lone-target-spells') : 0;
  const gear = 1 + worn(attacker, effect.formula === 'spell' ? 'spell-damage' : 'physical-damage') + (isBoss(r, target) ? worn(attacker, 'boss-damage') : 0) + lone;
  return sizeNow(r) * gear * effect.multiplier * opening * Math.min(combat.damageMultiplierCap, empower * rage) * challenge * (formOf(r.content, attacker)?.damageDealt ?? 1);
}

function formulaDamage(r: Round, attacker: PartyMember, target: Actor, effect: DamageEffect): number {
  const { combat } = r.content;
  const a = fighting(r, attacker), t = fighting(r, target), roll = damageRoll(r);
  switch (effect.formula) {
    case 'physical': {
      const str = currentStat(r, attacker, 'str', (attacker.kit?.weaponStr ?? 0) * ((effect.weaponStrMultiplier ?? 1) - 1));
      const power = effect.offense === 'higher-of-str-int' ? Math.max(str, a.int) : effect.offense === 'str-plus-int' ? str + a.int : str;
      return physicalDamage({ ...a, str: power }, { ...t, def: roundClean(t.def * (1 - (effect.defIgnored ?? 0))) }, roll, combat);
    }
    case 'spellblade': return spellbladeDamage(a, t, roll, combat);
    case 'spell': {
      const power = combat.spellTierPower[String(effect.tier)];
      if (power === undefined) throw new Error(`No spell power for tier ${effect.tier}`);
      return magicDamage(a, t, power, roll, combat);
    }
  }
}

function strike(r: Round, attacker: PartyMember, target: Actor, effect: DamageEffect, basicAttack: boolean, furyHit = false): void {
  const kind = effect.formula === 'spell' ? 'magic' : 'physical';
  const amount = hurt(r, attacker, target, formulaDamage(r, attacker, target, effect), offense(r, attacker, target, effect, furyHit, basicAttack), kind);
  if (effect.statDown) for (const stat of effect.statDown.stats) addStatus(r, target, { type: 'stat-down', stat, share: effect.statDown.share, turns: effect.statDown.turns });
  if (effect.poison) tryStatus(r, target, effect.poison.chance, { type: 'poison', turns: effect.poison.turns, maxHpShare: effect.poison.maxHpShare });
  const venom = kind === 'physical' ? Math.min(1, worn(attacker, 'poison-on-hit')) : 0;
  if (venom > 0 && alive(target) && r.rng.chance(venom)) addStatus(r, target, { type: 'poison', ...r.content.combat.gearPoison });
  if (effect.bleed) addStatus(r, target, { type: 'bleed', turns: effect.bleed.turns, amount: Math.max(r.content.combat.minDamage, roundClean(amount * effect.bleed.damageShare)) });
  if (effect.slow) {
    const immune = effect.slow.bossImmune && isBoss(r, target);
    tryStatus(r, target, immune ? 0 : effect.slow.chance, { type: 'slow', turns: effect.slow.turns });
  }
  const lifelink = kind === 'physical' ? statusOf(attacker, 'lifelink')?.share ?? 0 : 0;
  const drained = activeAuras(r).reduce((sum, a) => sum + (a.damageHealed ?? 0), lifelink + (effect.healShare ?? 0));
  if (drained > 0) heal(r, attacker, attacker, roundClean(amount * drained));
}

function damage(r: Round, attacker: PartyMember, effect: DamageEffect, chosen: Actor | undefined, basicAttack: boolean): void {
  const fury = effect.fury !== undefined && (statusOf(attacker, 'fury') !== undefined || worn(attacker, 'always-fury') > 0);
  const attacks = r.content.combat.furyAttacks;
  const hitWithFury = (target: Actor): void => {
    strike(r, attacker, target, effect, basicAttack);
    if (fury && effect.fury === 'second-hit') for (let i = 1; i < attacks && alive(target); i++) strike(r, attacker, target, effect, basicAttack, true);
  };
  if (effect.to === 'random-enemy') {
    const hits = (effect.hits ?? 1) * (fury && effect.fury === 'double-hits' ? attacks : 1);
    for (let i = 0; i < hits; i++) {
      const living = livingEnemies(r);
      if (living.length === 0) return;
      hitWithFury(r.rng.pick(living));
    }
    return;
  }
  for (const target of targetsOf(r, attacker, effect.to, chosen)) if (alive(target)) hitWithFury(target);
}

// --- Ability effects ---

function targetsOf(r: Round, actor: PartyMember, to: EffectTarget, chosen: Actor | undefined): Actor[] {
  switch (to) {
    case 'chosen': return chosen ? [chosen] : [];
    case 'self': return [actor];
    case 'all-enemies': return livingEnemies(r);
    case 'random-enemy': return livingEnemies(r).length ? [r.rng.pick(livingEnemies(r))] : [];
    case 'party': return livingParty(r);
    case 'other-party': return livingParty(r).filter((p) => p !== actor);
    case 'party-and-ko': return [...r.state.party];
  }
}

export interface AbilityUse { actor: PartyMember; chosen: Actor | undefined; isPrayer: boolean; basicAttack: boolean }

/** Applies every effect except those that act again at once, which the round handles: taking a form, acting in one, and using every Skill. */
export function applyEffect(r: Round, use: AbilityUse, effect: Exclude<Effect, { do: 'form' | 'form-move' | 'use-skills' }>): void {
  const { actor, chosen } = use;
  if (effect.do === 'damage') { damage(r, actor, effect, chosen, use.basicAttack); return; }
  for (const target of targetsOf(r, actor, effect.to, chosen)) {
    switch (effect.do) {
      case 'heal': {
        const roll = r.rng.range(effect.rollMin, effect.rollMax);
        const plain = effect.base + (actor.level + currentStat(r, actor, 'int')) * effect.intPower * roll + actor.level * effect.perLevel;
        const boost = use.isPrayer ? livingParty(r).reduce((best, p) => (p === target ? best : Math.max(best, formOf(r.content, p)?.otherAlliesHealPrayers ?? 1)), 1) : 1;
        const amount = plain * boost * sizeNow(r) * (1 + worn(actor, 'healing-done')), shared = effect.to === 'chosen' ? worn(actor, 'shared-healing') : 0;
        heal(r, actor, target, roundClean(amount));
        if (shared > 0) for (const other of livingParty(r)) if (other !== target) heal(r, actor, other, roundClean(amount * shared));
        break;
      }
      case 'heal-share': heal(r, actor, target, roundClean((effect.of === 'caster' ? actor : target).maxHp * effect.hpShare), effect.revives); break;
      case 'restore-mp': if (target.maxMp > 0) changeMp(r, target, Math.min(effect.max ?? Infinity, Math.max(effect.min ?? 0, Math.floor(target.maxMp * effect.share)))); break;
      case 'empower': addStatus(r, target, { type: 'empower', rank: effect.rank, turns: effect.turns }); break;
      case 'fury': addStatus(r, target, { type: 'fury', turns: effect.turns }); break;
      case 'lifelink': addStatus(r, target, { type: 'lifelink', turns: effect.turns, share: effect.physicalDamageHealed }); break;
      case 'poison': tryStatus(r, target, effect.chance, { type: 'poison', turns: effect.turns, maxHpShare: effect.maxHpShare }); break;
      case 'slow': tryStatus(r, target, effect.chance, { type: 'slow', turns: effect.turns }); break;
      case 'cleanse': for (const s of target.statuses.filter((x) => (effect.removes as string[]).includes(x.type)).slice(0, effect.count)) endStatus(r, target, s); break;
      case 'gauge': if (target.side === 'party') addGauge(r, target, effect.amount); break;
      case 'challenge': {
        // An enemy answers one Challenge at a time, so a newer one replaces an older one.
        for (const other of r.state.party) if (other !== actor && other.challenge === target.id) setChallenge(r, other, null);
        setChallenge(r, actor, target.id);
        const { bossRounds } = r.content.combat.challenge;
        delete actor.challengeRounds;
        if (bossRounds !== null && isBoss(r, target)) actor.challengeRounds = bossRounds;
        break;
      }
    }
  }
}

// --- Hits by enemies ---

/** A Challenged enemy hits its challenger for less, except with magic and breath. */
function challengeScale(r: Round, enemy: Enemy, target: PartyMember): number {
  return target.challenge === enemy.id ? r.content.combat.challenge.damageTaken : 1;
}

/** What an enemy's finished damage is multiplied by: the size of this wave's numbers, and its archetype's `damageByWorld`. */
function enemyScale(r: Round, enemy: Enemy): number {
  const { archetypes, enemies, waves } = r.content;
  return sizeNow(r) * (find(archetypes, find(enemies, enemy.enemyId).archetype).damageByWorld[worldOfWave(r.state.wave, waves.wavesPerWorld)] ?? 1);
}

export function enemyAttack(r: Round, enemy: Enemy, target: PartyMember, heavy: boolean): void {
  const { combat } = r.content;
  const a = fighting(r, enemy), t = fighting(r, target);
  const base = heavy ? heavyHitDamage(a, t, combat) : physicalDamage(a, t, damageRoll(r), combat);
  hurt(r, enemy, target, base, enemyScale(r, enemy) * challengeScale(r, enemy, target) * (heavy ? wornShield(target, 'heavy-hit-taken') : 1), 'physical');
}

/** An orison lowers stats before its damage is worked out, so the drop already counts. */
export function enemyOrison(r: Round, enemy: Enemy): void {
  const { combat } = r.content, { orison } = combat;
  const element = find(r.content.enemies, enemy.enemyId).ability?.element;
  const rank = Math.min(orison.maxRank, Math.max(1, Math.floor(enemy.level / orison.levelsPerRank)));
  const share = orison.baseStatDownShare + orison.statDownSharePerRank * (rank - 1);
  for (const target of livingParty(r)) {
    if (element) for (const stat of combat.elementStats[element]) addStatus(r, target, { type: 'stat-down', stat, share, turns: rank });
    hurt(r, enemy, target, magicDamage(fighting(r, enemy), fighting(r, target), combat.orisonPower, damageRoll(r), combat), enemyScale(r, enemy) * (element ? wornShield(target, 'element-damage-taken', element) : 1), 'magic');
  }
}

export function enemyBreath(r: Round, enemy: Enemy): void {
  for (const target of livingParty(r)) hurt(r, enemy, target, target.maxHp * r.content.combat.bossBreathMaxHpShare, 1, 'breath');
}

/** Poison and Slow from a Support use the same entry in abilities.json as the player's spell. */
export function enemyHex(r: Round, abilityId: string): void {
  for (const effect of find(r.content.actions, abilityId).effects) {
    if (effect.do !== 'poison' && effect.do !== 'slow') throw new Error(`A Support cannot cast "${effect.do}"`);
    for (const target of livingParty(r)) {
      tryStatus(r, target, effect.chance, effect.do === 'poison' ? { type: 'poison', turns: effect.turns, maxHpShare: effect.maxHpShare } : { type: 'slow', turns: effect.turns });
    }
  }
}

/** At the end of a round a limited Challenge counts down, and ends when it reaches 0. */
export function tickChallenge(r: Round, member: PartyMember): void {
  if (member.challenge === null) { delete member.challengeRounds; return; }
  if (member.challengeRounds === undefined || --member.challengeRounds > 0) return;
  const enemy = r.state.enemies.find((e) => e.id === member.challenge);
  if (enemy && !r.content.combat.challenge.bossRepeat) enemy.challengeSpent = true;
  delete member.challengeRounds;
  setChallenge(r, member, null);
}
