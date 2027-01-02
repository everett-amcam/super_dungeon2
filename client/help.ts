/** The guide. Every number and rule in it comes from the data files. */
import { RARITIES } from '../data/schema';
import { find, type Content } from '../engine/content';
import { h, openDialog } from './dom';
import { classDetail } from './select';
import { abilityText, capital, GROUP_NAMES, list, percent, plural, recoveryText, statName, tentText, TIER_NAMES, times } from './text';

export function openHelp(content: Content): void {
  openDialog('Guide', () => guide(content).map(({ title, body }, i) => h('details.guide', { open: i === 0 }, h('summary', {}, title), body)), { wide: true });
}

const items = (...lines: (string | HTMLElement | false)[]): HTMLElement => h('ul', {}, lines.filter((l) => l !== false).map((l) => h('li', {}, l)));

export function guide(content: Content): { title: string; body: HTMLElement[] }[] {
  const { combat, waves, run, elite, support } = content, gauge = combat.limitGauge, tiers = combat.priorityTiers;
  const named = (test: (a: Content['actions'][number]) => boolean): string => list(content.actions.filter(test).map((a) => a.name));
  const order: [number, string][] = [
    [tiers.special, 'Specials'], [tiers.alwaysFirst, `Always first: ${named((a) => a.priority === 'always-first')}`], [tiers.bossBreath, 'Boss breath'],
    [tiers.normal, 'Everything else'], [tiers.alwaysLast, `Always last: ${named((a) => a.priority === 'always-last')}`], [tiers.slowed, 'Anyone who is Slowed, except for Specials'],
  ];
  const empowers = combat.empowerMultiplier.map((m) => times(m));
  const consumables = run.consumables.map((c) => `${c.name}: ${recoveryText(c.restores)}${c.offerChance === undefined ? '' : ` It turns up after about ${percent(c.offerChance)} of normal waves.`}`);
  return [
    { title: 'How to play', body: [items(
      `Choose a command for each character. When the last one has orders, the round plays out.`,
      'Tap a target in the list or on the battlefield. Back undoes the last choice, as far as the first character.',
      'Keyboard: arrow keys and Enter to choose, Escape to go back.',
      'Tap a character in the party panel to see everyone in detail. The Menu has the battle speed and the log.',
      `A run is ${plural(waves.worlds.length, 'world')} of ${waves.wavesPerWorld} waves: ${list(waves.worlds.map((w) => w.name))}. The last wave of each is a boss.`,
      'Every living character gains a level after each wave. Anyone who is KO\'d misses it.')] },
    { title: 'Saving and leaving', body: [items(
      'The game saves after every action, in this browser. Save & exit, or closing the page, loses nothing: you come back to the same round of the same fight. Orders you have not finished giving are asked for again.',
      'Export writes the save to a file. Import reads it back, here or on another device.',
      'Giving up the run is different. It ends the run and counts as a wipe.')] },
    { title: 'Turn order', body: [h('p', {}, 'Lower numbers act first. Inside a group, a random roll decides each round.'), h('ol', {}, order.sort((a, b) => a[0] - b[0]).map(([, text]) => h('li', {}, text)))] },
    { title: 'Damage and buffs', body: [items(
      'STR attacks and DEF defends against physical damage. INT attacks and MND defends against magic. INT also raises Heal prayers.',
      `Empower 1, 2 and 3: ${list(empowers)} damage from physical attacks and Specials. Ordinary spells are not affected.`,
      `Rage: ${times(combat.rage.damageMultiplier)} the damage dealt, and ${times(combat.rage.damageTakenMultiplier)} the damage taken for that round. Empower and Rage together stop at ${times(combat.damageMultiplierCap)}.`,
      `Fury: single-target physical attacks hit ${plural(combat.furyAttacks, 'time')}. The second hit does not get Rage. ${named((a) => a.effects.some((e) => e.do === 'damage' && e.fury === 'double-hits'))} gets ${times(combat.furyAttacks)} as many hits.`,
      'Buffs and conditions do not count down on the round that wins a wave, and they carry over to the next one.')] },
    { title: 'Conditions', body: [items(
      'Bleeding takes a set amount of HP at the end of each round. A new wound replaces the old one and keeps the larger amount.',
      `Fire, Frost, Shock, Hydro and Darkness lower stats: ${list(Object.entries(combat.elementStats).map(([e, stats]) => `${capital(e)} lowers ${stats.length === 4 ? 'all four' : list(stats.map(statName))}`))}.`,
      `Poison: ${abilityText(content, find(content.actions, 'poison'))}`, `Slow: ${abilityText(content, find(content.actions, 'slow'))}`,
      `Restore ends conditions. ${content.actions.filter((a) => a.kind === 'prayer' && a.effects.every((e) => e.do === 'cleanse')).map((a) => `${a.name}: ${abilityText(content, a)}`).join(' ')}`)] },
    { title: 'Limit gauge and Specials', body: [items(
      `Losing 1% of maximum HP fills the gauge by ${gauge.perPercentHpLost}%. A kill gives ${gauge.killer}% to the killer and ${gauge.otherLivingMembers}% to everyone else standing.`,
      `At ${gauge.max}% the Attack command becomes the class's Special. For a Sylvan in a form, it joins the menu beside Feral and Shift.`, 'The gauge empties when the Special is used, when the character is KO\'d, and in the Tavern.')] },
    { title: 'Classes', body: content.classes.map((c) => h('details', {}, h('summary', {}, c.name), classDetail(content, c.id, 1))) },
    { title: 'Spells, Prayers and Arts', body: content.abilities.map((a) => h('p', {}, h('strong', {}, a.name), h('small', {}, ` ${[GROUP_NAMES[a.kind], a.mpCost ? `${a.mpCost} MP` : ''].filter(Boolean).join(', ')} `), abilityText(content, a))) },
    { title: 'Skills', body: content.skills.map((a) => h('p', {}, h('strong', {}, a.name), h('small', {}, ` ${a.mpCost} MP `), abilityText(content, a))) },
    { title: 'Enemies', body: [items(
      ...content.archetypes.map((a) => `${a.name}: ${a.role}.`),
      `Elite: a stronger ${list(elite.baseArchetypes, 'or')} with ${percent(elite.statMultiplier - 1)} better stats and ${plural(elite.actions, 'action')} a round. It wears a crown.`,
      `Heavy hits count DEF ${times(combat.heavyHit.defenseMultiplier)}, so they hurt casters most.`,
      `Boss breath takes ${percent(combat.bossBreathMaxHpShare)} of everyone's maximum HP.`,
      `Supports cast about ${percent(support.castChance)} of the time: they heal another enemy, or poison or Slow the party.`)] },
    { title: 'Between waves', body: [items(
      `Normal waves: choose one consumable, used at once.`, ...consumables,
      `Waves ${list(waves.rewards.gearWaves.map(String))} of each world: choose one of ${waves.rewards.offers} items. A boss gives ${waves.rewards.bossGearPicks} such choices, of better gear.`,
      `${tentText(content)} You can carry ${run.tent.max}. You start with ${run.tent.startWith}, and each Tavern gives ${run.tent.perTavern}.`,
      'Tavern, after each boss: everyone is revived and fully restored, classes can be changed and the stash is open.')] },
    { title: 'Gear, the stash and falling', body: [items(
      `The stash holds ${run.stash.slots} items and carries over from run to run. It is open at the start of a run, in the Tavern and at a Tent.`,
      'If the party falls, everything it wears drops at that wave. A later party that clears the wave gets it back. If that party falls first, the old gear is lost for good.',
      'Items in the stash are always safe.', 'Anyone who sets out with an empty Main Hand or Armor slot, at the start or from the Tavern, gets simple starting gear for it. It is gone once taken off, and is never stashed or dropped.', 'A two-handed weapon fills both hands. A second weapon in the off hand adds '.concat(percent(content.proficiency.offHandWeaponStatShare), ' of its stats and no extra attack.'),
      h('span', {}, 'The color of an item\'s name is its tier: ', RARITIES.flatMap((r, i) => [i ? ', ' : '', h(`span.item.${r}`, {}, `${capital(r)} (${TIER_NAMES[r].toLowerCase()})`)]), '.'),
      'Green items are White items with a bonus, which is larger the later they drop. Blue, Purple and Orange items have special effects that work in battle. Orange items are found only in the last world, and a run offers one at most.')] },
  ];
}
