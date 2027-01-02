import type { Ability } from '../data/schema';
import { find, type Content } from './content';
import {
  actorById, alive, applyEffect, changeMp, enemyAttack, enemyBreath, enemyHex, enemyOrison, formOf, heal, isSlowed, mpCostFor, worn,
  livingEnemies, livingParty, setAura, setForm, setStance, tickChallenge, tickStatuses, type Round,
} from './effects';
import { createEnemies, planEnemy, spawnsForWave, type EnemyPlan, type Spawn } from './enemies';
import { roundClean } from './content';
import { Rng, type RngState } from './rng';
import type { Actor, BattleEvent, BattleState, Command, Enemy, PartyMember } from './types';

// --- Setting up ---

/** The party comes in as it left the last wave. Without `spawns`, the wave table decides the enemies. */
export function startBattle(content: Content, party: readonly PartyMember[], wave: number, rng: RngState, spawns: readonly Spawn[] = spawnsForWave(content, wave)): BattleState {
  if (!party.some(alive)) throw new Error('A battle needs a living character');
  const { max } = content.combat.limitGauge;
  const ready = party.map(({ survived: _, ...m }): PartyMember => (alive(m) && worn(m, 'start-wave-gauge') > 0 ? { ...m, gauge: Math.min(max, m.gauge + max * worn(m, 'start-wave-gauge')) } : m));
  return copy({ wave, round: 0, outcome: 'ongoing', party: ready, enemies: createEnemies(content, wave, spawns), rng });
}

const copy = (state: BattleState): BattleState => JSON.parse(JSON.stringify(state)) as BattleState;

// --- Commands ---

/** Characters who need a command this round: everyone standing. */
export const awaitingCommand = (state: BattleState): PartyMember[] =>
  state.outcome === 'ongoing' ? state.party.filter(alive) : [];

export interface Choice {
  ability: Ability;
  /** Who may be picked, or null when there is nothing to pick. */
  targets: string[] | null;
}

function selectable(state: BattleState, ability: Ability): string[] | null {
  const ids = (list: Actor[]) => list.map((a) => a.id);
  switch (ability.target) {
    case 'enemy': return ids(state.enemies.filter(alive));
    case 'ally': return ids(state.party.filter(alive));
    case 'ko-ally': return ids(state.party.filter((p) => !alive(p)));
    case 'any-ally': return ids(state.party);
    default: return null;
  }
}

/** Lets a form act, as Feral does. */
const actsInForm = (ability: Ability): boolean => ability.effects.some((e) => e.do === 'form-move');

/**
 * Everything a character may do now. A full limit gauge replaces the plain Attack with the class Special.
 * In a form there is no Attack to replace: the Special joins Feral and the other forms.
 */
export function choicesFor(content: Content, state: BattleState, actorId: string): Choice[] {
  const member = awaitingCommand(state).find((p) => p.id === actorId);
  if (!member) return [];
  const def = find(content.classes, member.classId);
  const special = find(content.actions, def.special), skills = (member.kit?.skills ?? []).map((id) => find(content.actions, id));
  // A Special that only uses Skills is no use to someone with none, who keeps the plain Attack.
  const full = member.gauge >= content.combat.limitGauge.max && (skills.length > 0 || special.effects.some((e) => e.do !== 'use-skills'));
  const abilities = [
    ...content.commands.filter((c) => def.commands.includes(c.id) && !(full && c.basicAttack)),
    ...(full ? [special] : []),
    ...def.abilities.filter((a) => a.level <= member.level).map((a) => find(content.actions, a.id)),
    ...skills,
  ];
  const usable = ({ form }: PartyMember, a: Ability): boolean => (form
    ? actsInForm(a) || a.kind === 'special' || (a.kind === 'form' && !a.effects.some((e) => e.do === 'form' && e.form === form.id))
    : !actsInForm(a));
  return abilities
    .filter((a) => usable(member, a))
    // Gear can make abilities cheaper, so a choice carries what it costs this character.
    .map((a) => { const mpCost = mpCostFor(member, a); return mpCost === a.mpCost ? a : { ...a, mpCost }; })
    .filter((a) => a.mpCost <= member.mp && !(a.kind === 'aura' && member.aura === a.id))
    .map((ability) => ({ ability, targets: selectable(state, ability) }))
    // A boss that has already shaken off a Challenge cannot be Challenged again.
    .map((c) => (c.targets && c.ability.effects.some((e) => e.do === 'challenge') ? { ...c, targets: c.targets.filter((id) => !state.enemies.find((e) => e.id === id)?.challengeSpent) } : c))
    .filter((c) => c.targets === null || c.targets.length > 0);
}

/** What is wrong with a command, or undefined if it is fine. */
export function commandError(content: Content, state: BattleState, command: Command): string | undefined {
  const choice = choicesFor(content, state, command.actor).find((c) => c.ability.id === command.ability);
  if (!choice) return `${command.actor} cannot use ${command.ability} now`;
  if (choice.targets === null) return command.target === undefined ? undefined : `${command.ability} takes no target`;
  return command.target !== undefined && choice.targets.includes(command.target) ? undefined : `${command.ability} cannot target ${command.target ?? 'nobody'}`;
}

// --- The queue ---

type Tier = 'special' | 'alwaysFirst' | 'bossBreath' | 'normal' | 'alwaysLast';
const TIER = { special: 'special', 'always-first': 'alwaysFirst', normal: 'normal', 'always-last': 'alwaysLast' } as const;

type Queued = { actor: string; enemySide: boolean; tier: Tier; roll: number } & (
  | { do: 'ability'; ability: Ability; target: string | undefined }
  | { do: 'form-move' }
  | { do: 'enemy'; plan: EnemyPlan }
);

/** Negative when `a` acts before `b`. Slow is read now, so it also moves actions already waiting this round. */
function order(r: Round, a: Queued, b: Queued): number {
  const { priorityTiers } = r.content.combat;
  const tier = (q: Queued): number => {
    const actor = actorById(r.state, q.actor);
    return q.tier !== 'special' && actor && isSlowed(actor) ? priorityTiers.slowed : priorityTiers[q.tier];
  };
  return tier(a) - tier(b) || priorityTiers[a.tier] - priorityTiers[b.tier] || b.roll - a.roll || Number(b.enemySide) - Number(a.enemySide);
}

function takeNext(r: Round, queue: Queued[]): Queued | undefined {
  let best = 0;
  for (let i = 1; i < queue.length; i++) if (order(r, queue[i] as Queued, queue[best] as Queued) < 0) best = i;
  return queue.splice(best, 1)[0];
}

// --- Party actions ---

/** The chosen target, or a stand-in if it can no longer be used. */
function resolveTarget(r: Round, actor: PartyMember, ability: Ability, targetId: string | undefined): Actor | undefined {
  const chosen = targetId === undefined ? undefined : actorById(r.state, targetId);
  switch (ability.target) {
    case 'enemy': return chosen && alive(chosen) ? chosen : livingEnemies(r).length ? r.rng.pick(livingEnemies(r)) : undefined;
    case 'ally': {
      if (chosen && alive(chosen)) return chosen;
      const others = livingParty(r).filter((p) => p !== actor);
      return others.length ? r.rng.pick(others) : actor;
    }
    case 'ko-ally': return chosen && !alive(chosen) ? chosen : undefined;
    default: return chosen;
  }
}

function useAbility(r: Round, actor: PartyMember, ability: Ability, targetId: string | undefined): void {
  // MP is paid when the action comes up, so it can be gone by then.
  const cost = mpCostFor(actor, ability);
  if (actor.mp < cost) { r.events.push({ type: 'action-lost', actor: actor.id, name: ability.name, reason: 'no-mp' }); return; }
  changeMp(r, actor, -cost);
  const picks = ability.target === 'enemy' || ability.target === 'ally' || ability.target === 'ko-ally' || ability.target === 'any-ally';
  const chosen = picks ? resolveTarget(r, actor, ability, targetId) : undefined;
  if (picks && !chosen) { r.events.push({ type: 'action-lost', actor: actor.id, name: ability.name, reason: 'no-target' }); return; }
  r.events.push({ type: 'action', actor: actor.id, action: ability.id, name: ability.name, targets: chosen ? [chosen.id] : [] });
  // The gauge empties first, so what a Special earns counts toward the next one.
  if (ability.kind === 'special') { actor.gauge = 0; r.events.push({ type: 'gauge', target: actor.id, gauge: 0 }); }
  if (ability.kind === 'aura') setAura(r, actor, ability.id);
  applyEffects(r, actor, ability, chosen);
}

function applyEffects(r: Round, actor: PartyMember, ability: Ability, chosen: Actor | undefined): void {
  for (const effect of ability.effects) {
    if (effect.do === 'form') {
      const form = find(r.content.forms, effect.form);
      setForm(r, actor, { id: form.id, actionsLeft: form.actions });
      useFormMove(r, actor);
    } else if (effect.do === 'form-move') useFormMove(r, actor);
    else if (effect.do === 'use-skills') useEverySkill(r, actor, chosen);
    else applyEffect(r, { actor, chosen, isPrayer: ability.kind === 'prayer', basicAttack: ability.basicAttack === true }, effect);
  }
}

/** Every Skill the gear grants, for free. Attacks aim at the chosen enemy while it stands, and help goes to the most wounded ally. */
function useEverySkill(r: Round, actor: PartyMember, aimed: Actor | undefined): void {
  const share = (a: Actor): number => a.hp / a.maxHp;
  for (const id of actor.kit?.skills ?? []) {
    const skill = find(r.content.actions, id);
    const neediest = [...livingParty(r)].sort((a, b) => share(a) - share(b))[0];
    const chosen = skill.target === 'enemy' ? resolveTarget(r, actor, skill, aimed?.id) : skill.target === 'ally' ? neediest : undefined;
    if (skill.target === 'enemy' && !chosen) continue;
    r.events.push({ type: 'action', actor: actor.id, action: skill.id, name: skill.name, targets: chosen ? [chosen.id] : [] });
    if (skill.stance) setStance(r, actor, skill.stance);
    applyEffects(r, actor, skill, chosen);
  }
}

/** The form picks a move at random. It ends after its last action. */
function useFormMove(r: Round, actor: PartyMember): void {
  const form = formOf(r.content, actor);
  if (!form || !actor.form) return;
  let roll = r.rng.float();
  const picked = form.moves.find((m) => (roll -= m.chance) < 0) ?? form.moves[form.moves.length - 1];
  if (!picked) return;
  useAbility(r, actor, find(r.content.actions, picked.move), undefined);
  const actionsLeft = actor.form.actionsLeft - 1;
  setForm(r, actor, actionsLeft > 0 ? { id: form.id, actionsLeft } : null);
}

// --- Enemy actions ---

/** Whoever Guards with gear that draws attacks. A Challenge comes before it. */
const guardianOf = (r: Round): PartyMember | undefined => livingParty(r).find((p) => p.stance === 'guard' && worn(p, 'guard-draws-attacks') > 0);
const challengerOf = (r: Round, enemy: Enemy): PartyMember | undefined => livingParty(r).find((p) => p.challenge === enemy.id);

function useEnemyAction(r: Round, enemy: Enemy, plan: EnemyPlan): void {
  const { content, state } = r;
  const def = find(content.enemies, enemy.enemyId);
  const announce = (name: string, targets: Actor[], action = plan.action): void => { r.events.push({ type: 'action', actor: enemy.id, action, name, targets: targets.map((t) => t.id) }); };
  const attack = (heavy: boolean): void => {
    // Challenge redirects basic attacks and heavy hits, including those already waiting.
    const aimed = state.party.find((p) => p.id === plan.target && alive(p));
    const target = challengerOf(r, enemy) ?? guardianOf(r) ?? aimed ?? r.rng.pick(livingParty(r));
    announce(heavy ? def.ability?.name ?? 'Heavy hit' : find(content.actions, 'attack').name, [target], heavy ? 'heavy-hit' : 'attack');
    enemyAttack(r, enemy, target, heavy);
  };
  switch (plan.action) {
    case 'attack': attack(false); break;
    case 'heavy-hit': attack(true); break;
    case 'orison':
      changeMp(r, enemy, -content.combat.orison.mpCost);
      announce(def.ability?.name ?? 'Orison', livingParty(r));
      enemyOrison(r, enemy);
      break;
    case 'breath': announce(def.ability?.name ?? 'Breath', livingParty(r)); enemyBreath(r, enemy); break;
    case 'support': {
      const { cast } = find(content.support.types, def.supportType ?? '');
      if (cast.kind === 'ability') {
        const spell = find(content.actions, cast.ability);
        changeMp(r, enemy, -spell.mpCost);
        announce(spell.name, livingParty(r));
        enemyHex(r, cast.ability);
        break;
      }
      const share = (e: Enemy): number => e.hp / e.maxHp;
      const wounded = livingEnemies(r).filter((e) => e !== enemy && e.hp < e.maxHp).sort((a, b) => share(a) - share(b))[0];
      if (!wounded) { attack(false); break; }
      changeMp(r, enemy, -cast.mpCost);
      announce('Heal', [wounded]);
      heal(r, enemy, wounded, Math.max(1, Math.round(wounded.maxHp * cast.maxHpShare)));
      break;
    }
  }
}

// --- The round ---

/** The party first, then enemies: count statuses down and take poison. Then the round-end effects of forms and Auras. */
function endOfRound(r: Round): void {
  for (const member of r.state.party) if (alive(member)) { tickStatuses(r, member); setStance(r, member, null); tickChallenge(r, member); }
  for (const enemy of r.state.enemies) if (alive(enemy)) tickStatuses(r, enemy);
  const reviveHp = Math.max(0, ...livingParty(r).map((p) => formOf(r.content, p)?.revivesAtRoundEndHp ?? 0));
  if (reviveHp > 0) for (const member of r.state.party) if (!alive(member)) heal(r, null, member, reviveHp, true);
  for (const member of livingParty(r)) {
    const hp = worn(member, 'end-of-round-hp'), mp = worn(member, 'end-of-round-mp');
    if (hp > 0) heal(r, null, member, roundClean(member.maxHp * hp));
    if (mp > 0) changeMp(r, member, roundClean(member.maxMp * mp));
  }
  const auras = new Set(livingParty(r).flatMap((p) => p.aura ?? []));
  for (const id of auras) {
    const share = find(r.content.actions, id).aura?.mpShare;
    if (share !== undefined) for (const member of livingParty(r)) if (member.maxMp > 0) changeMp(r, member, Math.max(1, Math.round(member.maxMp * share)));
  }
}

/** A round in which both sides fall is a loss. */
function settle(r: Round): boolean {
  if (r.state.outcome !== 'ongoing') return true;
  if (livingParty(r).length === 0) r.state.outcome = 'lost';
  else if (livingEnemies(r).length === 0) r.state.outcome = 'won';
  else return false;
  // Winning skips the end of the round, so statuses do not count down. Stances never outlast a battle.
  for (const member of r.state.party) setStance(r, member, null);
  r.events.push({ type: 'battle-end', outcome: r.state.outcome });
  return true;
}

/**
 * Plays one round. Takes a state and one command for each character in `awaitingCommand`, and
 * returns a new state with everything that happened. The state passed in is not changed.
 */
export function resolveRound(content: Content, before: BattleState, commands: readonly Command[]): { state: BattleState; events: BattleEvent[] } {
  if (before.outcome !== 'ongoing') throw new Error('The battle is over');
  const waiting = awaitingCommand(before);
  for (const command of commands) { const error = commandError(content, before, command); if (error) throw new Error(error); }
  if (commands.length !== waiting.length || new Set(commands.map((c) => c.actor)).size !== waiting.length) throw new Error('Each waiting character needs exactly one command');

  const state = copy(before);
  const rng = Rng.fromState(state.rng);
  const r: Round = { content, state, rng, events: [{ type: 'round-start', round: state.round + 1 }] };

  const queue: Queued[] = [];
  const roll = (): number => rng.int(content.combat.speedRoll);
  // Party order, whatever order the commands came in, so the same choices always give the same result.
  for (const member of state.party.filter(alive)) {
    const command = commands.find((c) => c.actor === member.id);
    if (!command) continue;
    const ability = find(content.actions, command.ability);
    if (ability.stance) setStance(r, member, ability.stance);
    queue.push(actsInForm(ability)
      ? { actor: member.id, enemySide: false, tier: TIER[formOf(content, member)?.laterTurns ?? ability.priority], roll: roll(), do: 'form-move' }
      : { actor: member.id, enemySide: false, tier: TIER[ability.priority], roll: roll(), do: 'ability', ability, target: command.target });
  }
  for (const enemy of state.enemies.filter(alive)) for (const plan of planEnemy(content, state, enemy, rng)) {
    queue.push({ actor: enemy.id, enemySide: true, tier: plan.action === 'breath' ? 'bossBreath' : 'normal', roll: roll(), do: 'enemy', plan });
  }

  let over = false;
  while (!over && queue.length > 0) {
    const next = takeNext(r, queue);
    const actor = next && actorById(state, next.actor);
    if (!next || !actor || !alive(actor)) continue;
    if (next.do === 'enemy' && actor.side === 'enemy') useEnemyAction(r, actor, next.plan);
    else if (next.do === 'ability' && actor.side === 'party') useAbility(r, actor, next.ability, next.target);
    else if (next.do === 'form-move' && actor.side === 'party') useFormMove(r, actor);
    over = settle(r);
  }
  if (!over) { endOfRound(r); settle(r); }
  state.round++;
  r.events.push({ type: 'round-end', round: state.round });
  state.rng = rng.state();
  return { state, events: r.events };
}

