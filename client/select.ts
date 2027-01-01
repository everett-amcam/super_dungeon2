/** Choosing classes: the party at the start of a run, and one character at the start or in the Tavern. */
import { find, type Content } from '../engine/content';
import { CHARACTERS, statsWith } from '../engine/party';
import { noBonuses, proficiencyOf } from '../engine/gear';
import { lastWave, sizeWave } from '../engine/run';
import type { App } from './app';
import { colorOf, heroArt, titleOf } from './art';
import { bar, button, drawing, h, openDialog } from './dom';
import { abilityText, bonusText, capital, className, GROUP_NAMES, list, times, wornText } from './text';

const STATS = [['maxHp', 'HP'], ['maxMp', 'MP'], ['str', 'STR'], ['def', 'DEF'], ['int', 'INT'], ['mnd', 'MND']] as const;

/** Everything about a class, from the data. The bars compare classes halfway through a run, where their growth shows. */
export function classDetail(content: Content, classId: string, level: number, wave = level): HTMLElement {
  const def = find(content.classes, classId), middle = Math.round(lastWave(content) / 2), p = proficiencyOf(content, classId);
  const all = content.classes.map((c) => statsWith(content, c.id, middle)), own = statsWith(content, classId, middle);
  const now = statsWith(content, classId, level, noBonuses(), wave), find1 = (id: string) => find(content.actions, id);
  const commands = content.commands.filter((c) => def.commands.includes(c.id) && !c.basicAttack);
  const gear = [
    `${list(p.weapons.map(capital))} weapons${p.twoHanded ? ', two-handed too' : ', one-handed only'}`,
    p.dualWield && 'a second weapon in the off hand', p.offHand.length > 0 && list(p.offHand.map((o) => `${o}${o === 'focus' ? 'es' : 's'}`)),
    `${list(p.armor)} armor`, `${list(p.head.map((x) => `${x}s`))}`,
  ].filter(Boolean).join('; ');
  return h('div.class-detail', {},
    h('h3', {}, def.name, h('small', {}, titleOf(classId))),
    h('div.stat-bars', { title: `Compared with the other classes at level ${middle}` }, STATS.map(([key, name]) => [h('span', {}, name), bar(key, own[key] / Math.max(1, ...all.map((s) => s[key]))), h('b', {}, now[key])])),
    h('dl', {},
      commands.map((c) => [h('dt', {}, c.name), h('dd', {}, abilityText(content, c))]),
      h('dt.special', {}, `Special: ${find1(def.special).name}`), h('dd', {}, abilityText(content, find1(def.special))),
      def.abilities.length > 0 && [h('dt', {}, 'Learns'), h('dd', {}, def.abilities.map((a) => {
        const ability = find1(a.id);
        return h('details.learn', {}, h('summary', { class: a.level > level ? 'later' : undefined }, `${ability.name}`, h('small', {}, `level ${a.level}${GROUP_NAMES[ability.kind] ? `, ${GROUP_NAMES[ability.kind]}` : ''}${ability.mpCost ? `, ${ability.mpCost} MP` : ''}`)), h('p', {}, abilityText(content, ability)));
      }))],
      def.gear && [h('dt', {}, 'Gear'), h('dd', {}, `Every bonus from gear is ${times(def.gear.bonusMultiplier)} as large.`)],
      def.gear?.grantsSkills && [h('dt', {}, 'Skills from gear'), h('dd', {}, content.skills.map((skill) => {
        const from = [...new Set(content.gearSkills.filter((g) => g.skill === skill.id).map(wornText))];
        return h('details.learn', {}, h('summary', {}, skill.name, h('small', {}, `${list(from, 'or')}, ${skill.mpCost} MP`)), h('p', {}, abilityText(content, skill)));
      }))],
      h('dt', {}, 'Starts with'), h('dd', {}, `${list([def.starting.mainHand[0]!, def.starting.armor].map((id) => `${find(content.items, id).name} (${bonusText(find(content.items, id).bonuses)})`))}, if those slots are empty.`),
      h('dt', {}, 'Can wear'), h('dd', {}, capital(gear), '.')));
}

function classGrid(content: Content, character: string, chosen: string, pick: (classId: string) => void): HTMLElement {
  return h('div.class-grid', {}, content.classes.map((c) => button([drawing(heroArt(character, c.id)), h('span', {}, c.name)], () => pick(c.id), { 'aria-pressed': String(c.id === chosen), 'data-class': c.id })));
}

/** The four classes picked last, kept while the page is open. The first time it is the simulator's first reference party. */
let picked: string[] | null = null;

export function selectScreen(app: App): HTMLElement {
  const { content } = app, party = picked ??= app.game.run ? app.game.run.party.map((m) => m.classId) : [...content.targets.referenceParties[0]!];
  let active = 0;
  const main = h('main.select');
  const draw = (): void => {
    const character = CHARACTERS[active]!;
    main.replaceChildren(
      h('header.top', {}, h('div.where', {}, h('strong', {}, 'Choose your party')), h('div.row', {}, button('Back', () => { app.screen = 'title'; app.render(); }))),
      h('div.slots', { role: 'group', 'aria-label': 'Characters' }, CHARACTERS.map((id, i) => button([drawing(heroArt(id, party[i]!)), h('strong', {}, capital(id)), h('span', {}, className(content, party[i]!))], () => { active = i; draw(); }, { 'aria-pressed': String(i === active), style: `--color:${colorOf(id)}`, 'data-character': id }))),
      h('div.columns', {},
        h('section.window', { 'data-nav': true }, h('h2', {}, `${capital(character)}'s class`), classGrid(content, character, party[active]!, (classId) => { party[active] = classId; draw(); main.querySelector<HTMLElement>(`[data-class="${classId}"]`)?.focus(); }), h('p.quiet', {}, 'Two characters may share a class. Classes can be changed in the Tavern after each boss.')),
        h('section.window', {}, classDetail(content, party[active]!, 1))),
      h('footer.actions', {},
        active < CHARACTERS.length - 1 && button(`Next: ${capital(CHARACTERS[active + 1]!)}`, () => { active++; draw(); }),
        button('Start the run', () => app.begin([...party]), { class: 'primary big' })));
  };
  draw();
  return main;
}

/** Lets one character change class. */
export function openClassChange(app: App, character: string): void {
  const { content } = app, member = find(app.run.party, character);
  let chosen = member.classId;
  openDialog(`${capital(character)}: change class`, (close) => {
    const body = h('div');
    const draw = (): void => {
      body.replaceChildren(
        classGrid(content, character, chosen, (id) => { chosen = id; draw(); }),
        classDetail(content, chosen, member.level, sizeWave(app.run)),
        h('footer', {}, button('Cancel', close), button(chosen === member.classId ? 'No change' : `Become a ${className(content, chosen)}`, () => { close(); app.perform({ type: 'change-class', character, classId: chosen }); }, { class: 'primary', disabled: chosen === member.classId })));
    };
    draw();
    return [h('p.quiet', {}, `The level stays at ${member.level}. Gear the new class cannot use goes to the stash.`), body];
  }, { wide: true });
}
