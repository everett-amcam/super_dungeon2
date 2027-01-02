import type { Content } from '../engine/content';
import { magicDamage, physicalDamage, spellbladeDamage } from '../engine/damage';
import { awaitingCommand, choicesFor, type Choice } from '../engine/battle';
import { numberScale } from '../engine/stats';
import type { DamageEffect } from '../data/schema';
import type { Rng } from '../engine/rng';
import type { BattleState, Command, Enemy, PartyMember } from '../engine/types';

/** Chooses every command for one round. */
export type Policy = (content: Content, state: BattleState) => Command[];

const share = (a: { hp: number; maxHp: number }): number => a.hp / a.maxHp;

/** The state with HP back at the size the formulas in damage.ts use, so the two can be compared. */
function unsized(content: Content, state: BattleState): BattleState {
  const scale = numberScale(content.combat, state.wave), shrink = <T extends { hp: number; maxHp: number }>(a: T): T => ({ ...a, hp: a.hp / scale, maxHp: a.maxHp / scale });
  return { ...state, party: state.party.map(shrink), enemies: state.enemies.map(shrink) };
}

/** A plain, competent player: heal the hurt, buff for long fights, focus one target, use Specials when ready. */
export const steadyPolicy: Policy = (content, actual) => {
  const state = unsized(content, actual);
  const { combat } = content;
  const roll = (combat.roll.min + combat.roll.max) / 2;
  const enemies = state.enemies.filter((e) => e.hp > 0);
  const focus = [...enemies].sort((a, b) => a.hp - b.hp)[0] as Enemy;
  const toughest = [...enemies].sort((a, b) => b.str - a.str)[0] as Enemy;
  const longFight = enemies.reduce((sum, e) => sum + e.hp, 0) > 1.5 * state.party.reduce((sum, p) => sum + (p.hp > 0 ? physicalDamage(p, focus, roll, combat) : 0), 0);
  // Members choose in order, so later ones know which wounds and buffs are already being dealt with.
  const healing = new Set<string>(), buffing = new Set<string>(), curing = new Set<string>();
  let rallying = false;

  const power = (member: PartyMember, effect: DamageEffect): number => {
    const str = member.str + (member.kit?.weaponStr ?? 0) * ((effect.weaponStrMultiplier ?? 1) - 1);
    return effect.offense === 'higher-of-str-int' ? Math.max(str, member.int) : effect.offense === 'str-plus-int' ? str + member.int : str;
  };
  const expected = (member: PartyMember, choice: Choice): number => {
    let total = 0;
    for (const effect of choice.ability.effects) {
      if (effect.do !== 'damage') continue;
      const hit = (e: Enemy): number => {
        const base = effect.formula === 'physical' ? physicalDamage({ level: member.level, str: power(member, effect) }, { level: e.level, def: e.def * (1 - (effect.defIgnored ?? 0)) }, roll, combat) : effect.formula === 'spellblade' ? spellbladeDamage(member, e, roll, combat)
          : magicDamage(member, e, combat.spellTierPower[String(effect.tier)] ?? 0, roll, combat);
        const empower = effect.empowered ? member.statuses.find((s) => s.type === 'empower') : undefined;
        const buffs = (empower?.type === 'empower' ? combat.empowerMultiplier[empower.rank - 1] ?? 1 : 1) * (effect.fury && member.statuses.some((s) => s.type === 'fury') ? combat.furyAttacks : 1);
        const opening = effect.afflictedMultiplier !== undefined && e.statuses.length > 0 ? effect.afflictedMultiplier : 1;
        return Math.min(e.hp, base * effect.multiplier * buffs * opening * (1 + (effect.bleed ? effect.bleed.damageShare * effect.bleed.turns : 0)) * (choice.ability.basicAttack && member.challenge === e.id ? combat.challenge.attackDamage : 1));
      };
      total += effect.to === 'all-enemies' ? enemies.reduce((sum, e) => sum + hit(e), 0) : (effect.hits ?? 1) * hit(effect.to === 'chosen' && member.challenge ? enemies.find((e) => e.id === member.challenge) ?? focus : focus);
    }
    return total;
  };

  /** Roughly the share of a member's maximum HP the enemies take in a round: area attacks in full, single hits spread over the living. */
  const living = state.party.filter((p) => p.hp > 0).length;
  const threat = (member: PartyMember): number => enemies.reduce((sum, e) => {
    const def = content.enemies.find((d) => d.id === e.enemyId);
    const actions = def?.archetype === 'boss' ? content.waves.worlds[Math.floor((state.wave - 1) / content.waves.wavesPerWorld)]?.bossActions ?? 1 : e.elite ? content.elite.actions : 1;
    const soft = content.archetypes.find((a) => a.id === def?.archetype)?.damageByWorld[Math.floor((state.wave - 1) / content.waves.wavesPerWorld)] ?? 1;
    const hit = (soft * physicalDamage(e, member, roll, combat)) / member.maxHp;
    const kind = def?.ability?.kind, chance = def?.ability?.chance ?? 0;
    if (kind === 'breath') return sum + combat.bossBreathMaxHpShare + ((actions - 1) * hit) / living;
    if (kind === 'orison') return sum + actions * (chance * ((soft * magicDamage(e, member, combat.orisonPower, roll, combat)) / member.maxHp) + ((1 - chance) * hit) / living);
    return sum + (actions * hit * (kind === 'heavy-hit' ? 1 + chance / 2 : 1)) / living;
  }, 0);

  return awaitingCommand(state).map((member) => {
    const choices = choicesFor(content, state, member.id);
    const neediest = [...state.party].filter((p) => p.hp > 0).sort((a, b) => share(a) - share(b))[0];
    /** Someone the ability can reach: the one asked for, else the enemy everyone is on, else the most wounded ally. */
    const aim = (targets: string[], wanted?: string): string => [wanted, focus.id, neediest?.id].find((id) => id !== undefined && targets.includes(id)) ?? targets[0] as string;
    const command = (choice: Choice, target?: string): Command => ({ actor: member.id, ability: choice.ability.id, ...(choice.targets && { target: aim(choice.targets, target) }) });
    const having = (kind: string): Choice[] => choices.filter((c) => c.ability.effects.some((e) => e.do === kind));

    const special = choices.find((c) => c.ability.kind === 'special');
    if (special) return command(special);

    const fallen = state.party.find((p) => p.hp <= 0 && !healing.has(p.id));
    const revive = choices.find((c) => c.ability.target === 'ko-ally');
    if (fallen && revive) { healing.add(fallen.id); return command(revive, fallen.id); }

    const hurt = state.party.filter((p) => p.hp > 0 && share(p) < 0.55 && !healing.has(p.id)).sort((a, b) => share(a) - share(b))[0];
    const heals = having('heal').sort((a, b) => b.ability.mpCost - a.ability.mpCost);
    if (hurt && heals[0]) { healing.add(hurt.id); return command(heals[0], hurt.id); }
    const selfHeal = choices.find((c) => c.ability.target === 'self' && c.ability.effects.some((e) => e.do === 'heal-share'));
    if (selfHeal && share(member) < 0.45) return command(selfHeal);
    const rally = choices.find((c) => c.ability.kind === 'rally');
    if (rally && !rallying && state.party.filter((p) => p.hp > 0 && share(p) < 0.7).length >= 2) { rallying = true; return command(rally); }

    const auras = choices.filter((c) => c.ability.aura);
    const damageAura = auras.find((c) => c.ability.aura?.statIncrease?.str);
    if (member.aura === null && auras[0]) return command(damageAura ?? auras[0]);
    const challenge = choices.find((c) => c.ability.effects.some((e) => e.do === 'challenge'));
    if (challenge && member.challenge === null && longFight) return command(challenge, toughest.id);

    if (longFight) {
      // Worth a turn only for poison or Slow. The cheapest cure that reaches it will do.
      const cures = having('cleanse').filter((c) => c.ability.effects.length === 1).sort((a, b) => a.ability.mpCost - b.ability.mpCost);
      for (const p of state.party) {
        if (p.hp <= 0 || curing.has(p.id)) continue;
        const conditions = p.statuses.filter((s) => s.type === 'poison' || s.type === 'slow' || s.type === 'stat-down');
        const cure = cures.find((c) => c.ability.effects.some((e) => e.do === 'cleanse' && conditions.slice(0, e.count).some((s) => s.type !== 'stat-down' && s.turns > 1)));
        if (cure) { curing.add(p.id); return command(cure, p.id); }
      }
      const rouse = choices.find((c) => c.ability.effects.some((e) => e.do === 'fury' && e.to === 'party'));
      if (rouse && state.party.filter((p) => p.hp > 0 && p.str > p.int && !p.statuses.some((s) => s.type === 'fury')).length >= 2) return command(rouse);
      const striker = state.party.filter((p) => p.hp > 0 && !buffing.has(p.id)).sort((a, b) => b.str - a.str)[0];
      for (const kind of ['empower', 'fury']) {
        const buff = having(kind).filter((c) => c.ability.effects.length === 1).sort((a, b) => b.ability.mpCost - a.ability.mpCost)[0];
        if (striker && buff && !striker.statuses.some((s) => s.type === kind)) { buffing.add(striker.id); return command(buff, striker.id); }
      }
    }

    // A form is worth what its moves deal on an average turn, whether it is taken now or already worn. One that heals or revives is for a party in trouble.
    const formOf = (c: Choice) => c.ability.effects.flatMap((e) => (e.do === 'form' || e.do === 'form-move' ? [content.forms.find((f) => f.id === (e.do === 'form' ? e.form : member.form?.id))] : []))[0];
    const formValue = (c: Choice): number => {
      const form = formOf(c);
      if (!form) return 0;
      return form.damageDealt * form.moves.reduce((sum, m) => { const move = content.actions.find((a) => a.id === m.move); return sum + (move ? m.chance * expected(member, { ability: move, targets: null }) : 0); }, 0);
    };
    const mending = choices.find((c) => formOf(c)?.moves.some((m) => content.actions.find((a) => a.id === m.move)?.effects.some((e) => e.do === 'heal-share')));
    if (mending && (state.party.some((p) => p.hp <= 0) || state.party.filter((p) => p.hp > 0 && share(p) < 0.5).length >= 2)) return command(mending);

    // Rage is worth it when it finishes the target, or when what the enemies can do this round is small beside the HP in hand.
    const raging = (c: Choice): number => {
      const plain = expected(member, c);
      if (plain < focus.hp && plain * combat.rage.damageMultiplier >= focus.hp) return combat.rage.damageMultiplier;
      return share(member) - threat(member) * combat.rage.damageTakenMultiplier > 0.5 ? combat.rage.damageMultiplier : 0.5;
    };
    const best = choices.map((c) => ({ c, value: (expected(member, c) + formValue(c)) * (c.ability.stance === 'rage' ? raging(c) : 1) })).sort((a, b) => b.value - a.value)[0];
    if (!best) throw new Error(`${member.id} has nothing to do`);
    return command(best.c, member.challenge && best.c.ability.basicAttack ? member.challenge : focus.id);
  });
};

/** Picks anything legal. For tests that need every ability used in odd situations. */
export const randomPolicy = (rng: Rng): Policy => (content, state) =>
  awaitingCommand(state).map((member) => {
    const { ability, targets } = rng.pick(choicesFor(content, state, member.id));
    return { actor: member.id, ability: ability.id, ...(targets && { target: rng.pick(targets) }) };
  });

