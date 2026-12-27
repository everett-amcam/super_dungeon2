import type { Content } from '../engine/content';
import { magicDamage, physicalDamage, spellbladeDamage } from '../engine/damage';
import { awaitingCommand, choicesFor, type Choice } from '../engine/battle';
import type { Rng } from '../engine/rng';
import type { BattleState, Command, Enemy, PartyMember } from '../engine/types';

/** Chooses every command for one round. */
export type Policy = (content: Content, state: BattleState) => Command[];

const share = (a: { hp: number; maxHp: number }): number => a.hp / a.maxHp;

/** A plain, competent player: heal the hurt, buff for long fights, focus one target, use Specials when ready. */
export const steadyPolicy: Policy = (content, state) => {
  const { combat } = content;
  const roll = (combat.roll.min + combat.roll.max) / 2;
  const enemies = state.enemies.filter((e) => e.hp > 0);
  const focus = [...enemies].sort((a, b) => a.hp - b.hp)[0] as Enemy;
  const toughest = [...enemies].sort((a, b) => b.str - a.str)[0] as Enemy;
  const longFight = enemies.reduce((sum, e) => sum + e.hp, 0) > 1.5 * state.party.reduce((sum, p) => sum + (p.hp > 0 ? physicalDamage(p, focus, roll, combat) : 0), 0);
  // Members choose in order, so later ones know which wounds and buffs are already being dealt with.
  const healing = new Set<string>(), buffing = new Set<string>(), curing = new Set<string>();
  let rallying = false;

  const expected = (member: PartyMember, choice: Choice): number => {
    let total = 0;
    for (const effect of choice.ability.effects) {
      if (effect.do !== 'damage') continue;
      const hit = (e: Enemy): number => {
        const base = effect.formula === 'physical' ? physicalDamage(member, e, roll, combat) : effect.formula === 'spellblade' ? spellbladeDamage(member, e, roll, combat)
          : magicDamage(member, e, combat.spellTierPower[String(effect.tier)] ?? 0, roll, combat);
        const empower = effect.empowered ? member.statuses.find((s) => s.type === 'empower') : undefined;
        const buffs = (empower?.type === 'empower' ? combat.empowerMultiplier[empower.rank - 1] ?? 1 : 1) * (effect.fury && member.statuses.some((s) => s.type === 'fury') ? combat.furyAttacks : 1);
        return Math.min(e.hp, base * effect.multiplier * buffs * (choice.ability.basicAttack && member.challenge === e.id ? combat.challenge.attackDamage : 1));
      };
      total += effect.to === 'all-enemies' ? enemies.reduce((sum, e) => sum + hit(e), 0) : (effect.hits ?? 1) * hit(effect.to === 'chosen' && member.challenge ? enemies.find((e) => e.id === member.challenge) ?? focus : focus);
    }
    return total;
  };

  return awaitingCommand(state).map((member) => {
    const choices = choicesFor(content, state, member.id);
    const command = (choice: Choice, target?: string): Command => ({ actor: member.id, ability: choice.ability.id, ...(choice.targets && { target: target ?? choice.targets[0] as string }) });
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
      const cure = choices.find((c) => c.ability.effects.length === 1 && c.ability.effects.some((e) => e.do === 'cleanse'));
      const ill = state.party.find((p) => p.hp > 0 && !curing.has(p.id) && p.statuses.some((s) => (s.type === 'poison' || s.type === 'slow') && s.turns > 1));
      if (cure && ill) { curing.add(ill.id); return command(cure, ill.id); }
      const striker = state.party.filter((p) => p.hp > 0 && !buffing.has(p.id)).sort((a, b) => b.str - a.str)[0];
      for (const kind of ['empower', 'fury']) {
        const buff = having(kind).filter((c) => c.ability.effects.length === 1).sort((a, b) => b.ability.mpCost - a.ability.mpCost)[0];
        if (striker && buff && !striker.statuses.some((s) => s.type === kind)) { buffing.add(striker.id); return command(buff, striker.id); }
      }
    }

    const best = choices.map((c) => ({ c, value: expected(member, c) * (c.ability.stance === 'rage' ? (share(member) > 0.6 ? combat.rage.damageMultiplier : 0.5) : 1) })).sort((a, b) => b.value - a.value)[0];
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

