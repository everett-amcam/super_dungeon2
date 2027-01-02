/** Every screen between battles: recovery, rewards, camp, Tavern, victory and game over, and the gear panel they share. */
import type { Item } from '../data/schema';
import { find } from '../engine/content';
import { isStarter, startersFor, proficiencyOf, SLOTS, slotsFor, wornItems, type Slot } from '../engine/gear';
import { itemOf } from '../engine/items';
import { classChangeOpen, lastWave, sizeWave, stashOpen, type Offer } from '../engine/run';
import { numberScale } from '../engine/stats';
import type { PartyMember } from '../engine/types';
import type { App } from './app';
import { colorOf, heroArt, worldStyle } from './art';
import { itemTag, itemTags } from './items';
import { bar, button, confirmDialog, drawing, h, openDialog } from './dom';
import { gaugeText, levelNews } from './playback';
import { openClassChange } from './select';
import { bonusText, capital, className, itemKind, itemName, list, memberBadges, passiveText, plural, recoveryText, SLOT_NAMES, statChange, tentText, TIER_NAMES, worldAt, skillNames } from './text';

export function betweenScreen(app: App): HTMLElement {
  const { run } = app;
  const body = { recovery, reward, camp, tavern, start: camp, victory, over, battle: () => [] }[run.phase](app);
  return h(`main.between.${run.phase}`, { style: worldStyle(worldAt(app.content, run.wave).id) }, app.topBar(''), h('div.page', {}, body));
}

// --- Pieces ---

/** One item: what it is, what it adds, and what its passives do. */
function itemCard(app: App, id: string): HTMLElement[] {
  const item = itemOf(app.content, id), { maxHp } = item.bonuses;
  // HP from gear grows with the wave like all HP, so show what it adds now.
  const bonuses = { ...item.bonuses, ...(maxHp !== undefined && { maxHp: Math.round(maxHp * numberScale(app.content.combat, sizeWave(app.run))) }) };
  return [
    itemTag(app.content, id, 'strong'), h('small', {}, `${TIER_NAMES[item.rarity]}. ${itemKind(item)}`), h('span.bonus', {}, bonusText(bonuses)),
    ...(item.passives ?? []).map((p) => h('small.effect', {}, `${passiveText(p)}.`)),
  ];
}

const wearers = (app: App, item: Item): string => list(app.run.party.filter((m) => slotsFor(item, proficiencyOf(app.content, m.classId)).length > 0).map((m) => capital(m.id)));

function vitals(m: PartyMember, full: number): HTMLElement {
  return h('div.vitals', {},
    h('span.stat', {}, h('small', {}, 'HP'), h('b', {}, m.hp > 0 ? `${m.hp}/${m.maxHp}` : 'KO'), bar('hp', m.hp / m.maxHp)),
    m.maxMp > 0 && h('span.stat', {}, h('small', {}, 'MP'), h('b', {}, `${m.mp}/${m.maxMp}`), bar('mp', m.mp / m.maxMp)),
    h('span.stat', {}, h('small', {}, 'Limit'), h('b', {}, m.gauge >= full ? 'READY' : gaugeText(m.gauge)), bar(m.gauge >= full ? 'limit.full' : 'limit', m.gauge / full)));
}

/** The party at a glance. With `after`, it shows what a choice would change. */
function partyStrip(app: App, extra: (m: PartyMember) => (HTMLElement | false | null)[] = () => []): HTMLElement {
  const { content } = app;
  return h('div.strip', {}, app.run.party.map((m) => h('section.window.hero', { class: m.hp <= 0 ? 'down' : undefined, style: `--color:${colorOf(m.id)}` },
    h('div.head', {}, drawing(heroArt(m.id, m.classId, m.form?.id)), h('div', {}, h('strong', {}, capital(m.id)), h('small', {}, `${className(content, m.classId)}, level ${m.level}`))),
    vitals(m, content.combat.limitGauge.max),
    h('span.badges', {}, memberBadges(content, m).map((b) => h(`span.badge.${b.tone}`, { title: b.text }, b.short))),
    ...extra(m).filter((x): x is HTMLElement => !!x))));
}

function news(app: App): HTMLElement | null {
  const up = levelNews(app.content, (id) => find(app.run.party, id).classId, app.events);
  if (!up.length) return null;
  const learned = up.filter((n) => n.learned.length);
  return h('p.good', { role: 'status' }, `${list(up.map((n) => capital(n.character)))} reached level ${up[0]!.level}. `, learned.map((n) => `${capital(n.character)} learned ${list(n.learned)}. `));
}

/** Asks which items to throw away so the rest fit. */
export function chooseDiscards(app: App, pool: readonly string[], count: number, done: (discard: string[]) => void): void {
  const chosen = new Set<number>();
  openDialog('The stash is full', (close) => {
    const ok = button('Throw away', () => { close(); done([...chosen].map((i) => pool[i]!)); }, { class: 'danger', disabled: true }) as HTMLButtonElement;
    const text = h('p');
    const update = (): void => { ok.disabled = chosen.size !== count; text.textContent = `The stash holds ${app.content.run.stash.slots}. Choose ${plural(count, 'item')} to throw away for good (${chosen.size} chosen).`; };
    update();
    return [text, h('div.stash', {}, pool.map((id, i) => {
      const b = button(itemCard(app, id), () => { if (!chosen.delete(i)) chosen.add(i); b.setAttribute('aria-pressed', String(chosen.has(i))); update(); }, { 'aria-pressed': 'false' });
      return b;
    })), h('footer', {}, button('Cancel', close), ok)];
  }, { wide: true });
}

// --- The gear panel ---

type Selected = { from: 'stash'; id: string } | { from: 'worn'; id: string; character: string; slot: Slot };
/** Kept between draws, so the panel stays where it was after an action. */
let selected: Selected | null = null;

/** Buttons for every place the item could go, each with what it would change. */
function equipButtons(app: App, id: string, action: (character: string, slot: Slot) => Parameters<App['preview']>[0]): HTMLElement[] {
  const { content, run } = app, item = itemOf(content, id);
  return run.party.flatMap((m) => slotsFor(item, proficiencyOf(content, m.classId)).map((slot) => {
    const act = action(m.id, slot), after = app.preview(act).run!, now = run.equipment[m.id]!;
    const had = m.kit?.skills ?? [], has = find(after.party, m.id).kit?.skills ?? [], gained = has.filter((s) => !had.includes(s)), lost = had.filter((s) => !has.includes(s));
    const off = SLOTS.filter((s) => now[s] !== null && now[s] !== after.equipment[m.id]![s]).map((s) => itemName(content, now[s]!));
    return button([h('span.label', {}, `${capital(m.id)}, ${SLOT_NAMES[slot]}`), h('span.text', {}, statChange(m, find(after.party, m.id)), gained.length > 0 && `. Skill: ${skillNames(content, gained)}`, lost.length > 0 && `. Loses ${skillNames(content, lost)}`, off.length > 0 && `. Replaces ${list(off)}`)],
      () => { selected = null; app.perform(act); }, { style: `--color:${colorOf(m.id)}`, class: 'equip', 'data-equip': `${m.id}/${slot}` });
  }));
}

function gearPanel(app: App): HTMLElement {
  const { content, run, game } = app;
  const chosen = selected;
  if (chosen && (chosen.from === 'stash' ? !game.stash.includes(chosen.id) : run.equipment[chosen.character]?.[chosen.slot] !== chosen.id)) selected = null;
  const pick = (next: Selected): void => { selected = JSON.stringify(next) === JSON.stringify(selected) ? null : next; app.render(); document.querySelector('.item-actions')?.scrollIntoView({ block: 'nearest' }); };
  const isOn = (s: Selected): string => String(JSON.stringify(s) === JSON.stringify(selected));

  const worn = h('div.strip', {}, run.party.map((m) => h('section.window.hero', { style: `--color:${colorOf(m.id)}` },
    h('strong', {}, `${capital(m.id)}, ${className(content, m.classId)}`),
    h('small', {}, `HP ${m.maxHp}, MP ${m.maxMp}, STR ${m.str}, DEF ${m.def}, INT ${m.int}, MND ${m.mnd}`),
    find(content.classes, m.classId).gear?.grantsSkills && h('small', {}, `Skills: ${skillNames(content, m.kit?.skills ?? []) || 'none'}`),
    SLOTS.map((slot) => {
      const id = run.equipment[m.id]![slot];
      const starter = classChangeOpen(run) ? startersFor(content, run.equipment[m.id]!, m.classId).find((s) => s.slot === slot) : undefined;
      if (id === null) return h('span.slot.empty', {}, h('small', {}, SLOT_NAMES[slot]), starter ? `empty: sets out with a ${itemName(content, starter.item)}` : 'empty');
      const at: Selected = { from: 'worn', id, character: m.id, slot };
      return button([h('small', {}, SLOT_NAMES[slot]), itemTag(content, id)], () => pick(at), { class: 'slot', 'aria-pressed': isOn(at) });
    }))));

  const stash = h('div.stash', {}, game.stash.map((id) => {
    const at: Selected = { from: 'stash', id }, who = wearers(app, itemOf(content, id));
    return button([...itemCard(app, id), h('small', {}, who ? `For ${who}` : 'Nobody here can use it')], () => pick(at), { 'aria-pressed': isOn(at), class: who ? undefined : 'unusable', 'data-item': id });
  }));

  let actions: HTMLElement | null = null;
  if (selected) {
    const s = selected;
    actions = h('section.window.item-actions', {}, h('div.card', {}, itemCard(app, s.id)),
      s.from === 'stash'
        ? h('div.choices', {}, equipButtons(app, s.id, (character, slot) => ({ type: 'equip', character, item: s.id, slot })),
          button('Throw away…', () => confirmDialog(`Throw away ${itemName(content, s.id)}?`, ['It is gone for good.'], 'Throw away', () => { selected = null; app.perform({ type: 'discard', item: s.id }); }, true), { class: 'danger' }))
        : h('div.choices', {}, button(isStarter(content, s.id) ? 'Throw away' : `Take off ${capital(s.character)}`, () => { selected = null; app.perform({ type: 'unequip', character: s.character, slot: s.slot }); }, { class: 'primary' })));
  }
  return h('div', {}, h('h2', {}, 'Worn'), worn, actions, h('h2', {}, `Stash, ${game.stash.length} of ${content.run.stash.slots}`),
    game.stash.length ? stash : h('p.quiet', {}, `The stash is empty. Gear comes from waves ${list(content.waves.rewards.gearWaves.map(String))} of each world, and from bosses.`));
}

// --- The screens ---

function recovery(app: App): HTMLElement[] {
  const items = app.game.fallen?.items ?? [];
  return [h('h1', {}, 'You found a fallen party'), ...[news(app)].filter((x) => x !== null),
    h('p', {}, 'An earlier party fell here. What they wore goes into your stash.'),
    h('div.stash', {}, items.map((id) => h('div.window.card', {}, itemCard(app, id)))),
    h('footer.actions', {}, button('Take the gear', () => app.perform({ type: 'recover' }), { class: 'primary big', 'data-first': true }))];
}

function reward(app: App): HTMLElement[] {
  const offer = app.run.offers[0]!, more = app.run.offers.length - 1;
  return [h('h1', {}, `Wave ${app.run.wave} cleared`), ...[news(app)].filter((x) => x !== null),
    h('p', {}, offer.kind === 'consumable' ? 'Choose one. It is used at once.' : `Choose one item, to wear now or keep in the stash.${more > 0 ? ` ${plural(more, 'more choice')} after this one.` : ''}`),
    offer.kind === 'consumable' ? consumables(app, offer) : gearOffer(app, offer),
    h('h2', {}, 'The party'), partyStrip(app)];
}

function consumables(app: App, offer: Offer): HTMLElement {
  const { content, run } = app;
  // Nothing has the focus here: a player tapping Enter through the last round must not choose by accident.
  return h('div.offers', { 'data-nav': true }, offer.options.map((id) => {
    const c = find(content.run.consumables, id), after = app.preview({ type: 'take-reward', option: id }).run!.party;
    const changes = run.party.flatMap((m, n) => {
      const next = after[n]!;
      const parts = [m.hp <= 0 && next.hp > 0 ? `returns with ${next.hp} HP` : next.hp !== m.hp && `HP ${m.hp} → ${next.hp}`, next.mp !== m.mp && `MP ${m.mp} → ${next.mp}`].filter(Boolean);
      return parts.length ? [h('li', { style: `--color:${colorOf(m.id)}` }, `${capital(m.id)}: ${parts.join(', ')}`)] : [];
    });
    return button([h('strong', {}, c.name), h('span', {}, recoveryText(c.restores)), changes.length ? h('ul', {}, changes) : h('span.quiet', {}, 'Would change nothing now.')],
      () => app.perform({ type: 'take-reward', option: id }), { class: 'offer', 'data-option': id });
  }));
}

function gearOffer(app: App, offer: Offer): HTMLElement {
  return h('div', { 'data-nav': true }, h('div.offers', {}, offer.options.map((id) => h('section.window.offer', { 'data-option': id }, h('div.card', {}, itemCard(app, id)),
    h('div.choices', {}, equipButtons(app, id, (character, slot) => ({ type: 'take-reward', option: id, equip: { character, slot } })),
      button('Put in the stash', () => app.perform({ type: 'take-reward', option: id }), { 'data-stash': id }))))),
  // The engine declines an offer by taking an item and throwing it away.
  h('footer.actions', {}, button('Take none of them', () => confirmDialog('Leave all of it?', ['These items will not be offered again now.'], 'Leave it', () => app.perform({ type: 'take-reward', option: offer.options[0]!, discard: [offer.options[0]!] })))));
}

function next(app: App): HTMLElement {
  const wave = app.run.wave + 1, boss = wave % app.content.waves.wavesPerWorld === 0;
  return button(`Start wave ${wave}${boss ? ': the boss' : ''}`, () => { selected = null; app.perform({ type: 'next-wave' }); }, { class: 'primary big', 'data-first': true });
}

function camp(app: App): HTMLElement[] {
  const { run, content } = app, open = stashOpen(run);
  return [h('h1', {}, run.phase === 'start' ? 'Get ready' : 'Camp'),
    h('p', {}, run.phase === 'start' ? 'Put on gear from the stash before you go. What the party wears is dropped if it falls. What stays in the stash is safe. An empty Main Hand or Armor slot is filled with simple starting gear.'
      : run.tentPitched ? 'The Tent is up and the stash is open until the next wave.'
        : run.tents > 0 ? `You carry ${plural(run.tents, 'Tent')}. ${tentText(content)}` : 'You have no Tent. The Tavern after the next boss gives you one.'),
    h('footer.actions', {}, run.phase === 'camp' && !run.tentPitched && run.tents > 0 && button('Pitch the Tent', () => app.perform({ type: 'pitch-tent' }), { class: 'big' }), next(app)),
    partyStrip(app, (m) => [classChangeOpen(run) && button('Change class', () => openClassChange(app, m.id), { 'data-change': m.id })]),
    ...(open ? [gearPanel(app)] : [])];
}

function tavern(app: App): HTMLElement[] {
  const { run, content } = app;
  return [h('h1', {}, 'The Tavern'),
    h('p', {}, `Everyone is back on their feet and fully restored. Limit gauges and Auras are reset. You carry ${plural(run.tents, 'Tent')}. Next: ${worldAt(content, run.wave + 1).name}.`),
    h('footer.actions', {}, next(app)),
    partyStrip(app, (m) => [button('Change class', () => openClassChange(app, m.id), { 'data-change': m.id })]), gearPanel(app)];
}

function victory(app: App): HTMLElement[] {
  const { run, content } = app, worn = Object.values(run.equipment).flatMap(wornItems).filter((id) => !isStarter(content, id));
  const finish = (): void => app.perform({ type: 'finish' });
  return [h('h1', {}, 'Victory'), h('p', {}, `The party has cleared all ${lastWave(content)} waves. Move what you want to keep into the stash. Anything still worn is gone when the run ends.`),
    h('footer.actions', {}, button('Finish the run', () => (worn.length ? confirmDialog('Finish the run?', [['Still worn, and lost for good: ', itemTags(content, worn), '.']], 'Finish', finish, true) : finish()), { class: 'primary big', 'data-first': true })),
    gearPanel(app)];
}

function over(app: App): HTMLElement[] {
  const { run, game, content } = app, won = run.result === 'won', names = (ids: readonly string[]) => itemTags(content, ids);
  const lost = app.events.flatMap((e) => (e.type === 'fallen-dropped' ? e.lost : e.type === 'gear-lost' ? e.items : []));
  return [h('h1', {}, won ? 'The dungeon is beaten' : 'Game over'),
    h('p.lead', {}, won ? `${list(run.party.map((m) => className(content, m.classId)))} cleared all ${lastWave(content)} waves.`
      : run.result === 'lost' ? `The party fell at wave ${run.wave}, in the ${worldAt(content, run.wave).name}.` : run.wave === 0 ? 'The run was given up before the first wave.' : `The run was given up at wave ${run.wave}, in the ${worldAt(content, run.wave).name}.`),
    ...(!won && game.fallen ? [h('p', {}, `Lying at wave ${game.fallen.wave}: `, names(game.fallen.items), '. Clear that wave with a later party to get it back. If that party falls first, it is lost.')] : []),
    ...(!won && !game.fallen ? [h('p', {}, 'Nobody was wearing anything found in the dungeon, so no gear was dropped.')] : []),
    ...(lost.length ? [h('p.warn', {}, 'Lost for good: ', names(lost), '.')] : []),
    h('p', {}, `The stash holds ${plural(game.stash.length, 'item')}`, game.stash.length > 0 && [': ', names(game.stash)], '.'),
    h('footer.actions', {}, button('New run', () => { app.screen = 'select'; app.render(); }, { class: 'primary big', 'data-first': true }), button('Battle log', () => app.openLog()), button('Title', () => app.toTitle(), {}))];
}
