/** The battle screen: choosing commands, and playing back what the engine says happened. */
import type { Ability } from '../data/schema';
import { awaitingCommand, choicesFor, type Choice } from '../engine/battle';
import { find } from '../engine/content';
import { emptyEquipment, wornItems } from '../engine/gear';
import type { RunEvent } from '../engine/run';
import type { Actor, BattleState, Command, PartyMember } from '../engine/types';
import type { App } from './app';
import { colorOf, enemyArt, heroArt, worldStyle } from './art';
import { bar, button, drawing, h, openDialog } from './dom';
import { applyEvent, gaugeText, logLine, pause, SPEEDS } from './playback';
import { mpCostFor } from '../engine/effects';
import { itemTags } from './items';
import { abilityText, capital, className, enemyNames, GROUP_NAMES, memberBadges, movesText, statusBadge, worldAt, type Badge } from './text';

type Menu = { at: 'main' } | { at: 'group'; kind: Ability['kind'] } | { at: 'target'; choice: Choice; from: Menu };
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const badges = (all: Badge[]): HTMLElement => h('span.badges', {}, all.map((b) => h(`span.badge.${b.tone}`, { title: b.text }, b.short)));

export class BattleScreen {
  /** What is on screen. During playback it runs behind the engine's state. */
  private shown!: BattleState;
  private pending: Command[] = [];
  private menu: Menu = { at: 'main' };
  private names: Record<string, string> = {};
  private timer: ReturnType<typeof setTimeout> | undefined;
  private skipping = false;
  private playing = false;
  private readonly figures = new Map<string, HTMLElement>();
  private readonly rows = new Map<string, HTMLElement>();
  private readonly banner = h('div.banner', { role: 'status' });
  private readonly panel = h('section.window.commands', { 'data-nav': true, 'aria-label': 'Commands' });
  private readonly round = h('span');

  constructor(private readonly app: App) {}

  // --- Setting up ---

  /** Shows a state that is waiting for commands. */
  show(state: BattleState): void {
    const first = this.figures.size === 0;
    this.shown = copy(state);
    this.pending = [];
    this.menu = { at: 'main' };
    this.playing = false;
    if (first) this.build();
    this.sync();
    this.drawPanel();
  }

  private build(): void {
    const { app, shown } = this, { content } = app;
    this.names = { ...enemyNames(content, shown.enemies), ...Object.fromEntries(shown.party.map((p) => [p.id, capital(p.id)])) };
    if (shown.round === 0) app.log.push(`Wave ${shown.wave}`);
    const figure = (a: Actor): HTMLElement => {
      const boss = a.side === 'enemy' && find(content.enemies, a.enemyId).archetype === 'boss';
      const el = h(`button.figure.${a.side}`, { type: 'button', class: boss ? 'boss' : undefined, onclick: () => this.pick(a.id) },
        h('span.name', {}, this.names[a.id]), h('span.body'), h('span.vitals'));
      this.figures.set(a.id, el);
      return el;
    };
    const status = h('section.window.party', { 'aria-label': 'Party' }, shown.party.map((p) => {
      const row = h('button.member', { type: 'button', style: `--color:${colorOf(p.id)}`, title: 'Show details', onclick: () => this.inspect() });
      this.rows.set(p.id, row);
      return row;
    }));
    const top = app.topBar('');
    top.querySelector('.where')?.append(this.round);
    app.root.replaceChildren(h('main.battle', { style: worldStyle(worldAt(content, shown.wave).id) },
      top,
      h('div.field', { onclick: () => { if (this.playing) this.skip(); } },
        this.banner,
        h('div.side.enemies', {}, shown.enemies.map(figure)),
        h('div.side.heroes', {}, shown.party.map(figure))),
      h('div.panels', {}, this.panel, status)));
  }

  stop(): void { clearTimeout(this.timer); this.playing = false; }

  // --- Drawing the state ---

  private sync(): void { for (const a of [...this.shown.party, ...this.shown.enemies]) this.syncActor(a); this.round.textContent = `Round ${this.shown.round + 1}`; }

  private syncActor(a: Actor): void {
    const { content } = this.app, el = this.figures.get(a.id);
    if (!el) return;
    const look = a.side === 'enemy' ? a.enemyId : `${a.classId}/${a.form?.id ?? ''}`, body = el.querySelector('.body');
    if (body && el.dataset['look'] !== look) {
      el.dataset['look'] = look;
      body.replaceChildren(drawing(a.side === 'enemy' ? enemyArt(a.enemyId, a.elite) : heroArt(a.id, a.classId, a.form?.id)));
    }
    el.classList.toggle('down', a.hp <= 0);
    const challengers = a.side === 'enemy' ? this.shown.party.filter((p) => p.challenge === a.id) : [];
    el.classList.toggle('challenged', challengers.length > 0);
    if (a.side === 'party') { el.classList.toggle('aura', a.aura !== null); el.classList.toggle('rage', a.stance === 'rage'); el.classList.toggle('guard', a.stance === 'guard'); this.syncRow(a); }
    el.title = a.side === 'enemy' ? `${this.names[a.id]}: ${a.hp} of ${a.maxHp} HP` : `${this.names[a.id]}, ${className(content, a.classId)}`;
    el.querySelector('.vitals')?.replaceChildren(...(a.side === 'enemy' ? [bar('hp', a.hp / a.maxHp), badges([
      ...challengers.map((p): Badge => ({ short: `◎ ${capital(p.id)}`, tone: 'good', text: `Challenged by ${capital(p.id)}` })), ...a.statuses.map((s) => statusBadge(content, s))])] : []));
  }

  private syncRow(m: PartyMember): void {
    const { content } = this.app, row = this.rows.get(m.id);
    if (!row) return;
    const command = this.pending.find((c) => c.actor === m.id), full = m.gauge >= content.combat.limitGauge.max;
    row.classList.toggle('down', m.hp <= 0);
    row.classList.toggle('current', !this.playing && this.current()?.id === m.id);
    row.replaceChildren(
      h('span.who', {}, h('strong', {}, capital(m.id)), h('small', {}, `${className(content, m.classId)} ${m.level}`)),
      h('span.stat', {}, h('small', {}, 'HP'), h('b', {}, m.hp <= 0 ? 'KO' : `${m.hp}/${m.maxHp}`), bar(m.hp / m.maxHp < 0.3 ? 'hp.low' : 'hp', m.hp / m.maxHp)),
      m.maxMp > 0 ? h('span.stat', {}, h('small', {}, 'MP'), h('b', {}, `${m.mp}/${m.maxMp}`), bar('mp', m.mp / m.maxMp)) : h('span.stat'),
      h('span.stat', { title: `Limit gauge: ${gaugeText(m.gauge)}` }, h('small', {}, 'Limit'), h('b', {}, full ? 'READY' : gaugeText(m.gauge)), bar(full ? 'limit.full' : 'limit', m.gauge / content.combat.limitGauge.max)),
      h('span.notes', {}, badges(memberBadges(content, m)), command && !this.playing && h('em', {}, `${find(content.actions, command.ability).name}${command.target && command.target !== m.id ? ` → ${this.names[command.target]}` : ''}`)),
    );
  }

  /** Everyone's numbers and statuses in full, for screens without a mouse to hover with. */
  private inspect(): void {
    const { content } = this.app, { equipment } = this.app.run;
    const notes = (all: Badge[]): HTMLElement | null => (all.length ? h('ul', {}, all.map((b) => h('li', {}, b.text))) : null);
    openDialog('Details', () => [
      ...this.shown.party.map((m) => h('section.detail', { style: `--color:${colorOf(m.id)}` },
        h('h3', {}, `${capital(m.id)}, ${className(content, m.classId)} level ${m.level}`),
        h('p', {}, `STR ${m.str}, DEF ${m.def}, INT ${m.int}, MND ${m.mnd} before Auras and drops`),
        h('p.quiet', {}, 'Wearing ', wornItems(equipment[m.id] ?? emptyEquipment()).length > 0 ? itemTags(content, wornItems(equipment[m.id]!)) : 'nothing'),
        notes(memberBadges(content, m)))),
      ...this.shown.enemies.filter((e) => e.hp > 0).map((e) => h('section.detail', {}, h('h3', {}, this.names[e.id]), h('p', {}, `${e.hp} of ${e.maxHp} HP`), notes(e.statuses.map((s) => statusBadge(content, s))))),
    ], { wide: true });
  }

  // --- Choosing commands ---

  private current(): PartyMember | undefined { return awaitingCommand(this.shown)[this.pending.length]; }

  private drawPanel(): void {
    const member = this.current(), { content } = this.app;
    for (const p of this.shown.party) this.syncActor(p);
    for (const [id, el] of this.figures) {
      const target = this.menu.at === 'target' && !!this.menu.choice.targets?.includes(id);
      el.classList.toggle('target', target);
      el.classList.toggle('current', member?.id === id);
      (el as HTMLButtonElement).disabled = !target;
    }
    if (member) {
      const choices = choicesFor(content, this.shown, member.id), menu = this.menu;
      const canBack = menu.at !== 'main' || this.pending.length > 0;
      this.panel.replaceChildren(
        h('header', { style: `--color:${colorOf(member.id)}` }, h('h2', {}, `${capital(member.id)} the ${className(content, member.classId)}`), canBack && button('Back', () => this.back(), { class: 'back' })),
        menu.at === 'target' ? this.targetList(menu.choice) : this.abilityList(member, choices, menu));
    }
    this.panel.scrollTop = 0;
    this.panel.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
  }

  private abilityList(member: PartyMember, choices: Choice[], menu: Menu): HTMLElement {
    const { content } = this.app;
    const learned = [...find(content.classes, member.classId).abilities.filter((a) => a.level <= member.level).map((a) => a.id), ...(member.kit?.skills ?? [])].map((id) => find(content.actions, id));
    const form = member.form && find(content.forms, member.form.id);
    const entry = (ability: Ability): HTMLElement => {
      const choice = choices.find((c) => c.ability.id === ability.id);
      const why = choice ? null : member.aura === ability.id ? 'already up' : form && ability.effects.some((e) => e.do === 'form' && e.form === form.id) ? 'already in it' : mpCostFor(member, ability) > member.mp ? 'not enough MP' : 'nobody to use it on';
      return button([h('span.label', {}, ability.name, ability.mpCost > 0 && h('small', {}, `${mpCostFor(member, ability)} MP`)), h('span.text', {}, why ? `(${capital(why)}) ` : '', form && ability.effects.some((e) => e.do === 'form-move') ? `${form.name}, ${member.form!.actionsLeft} left. ${movesText(content, form)}` : abilityText(content, ability))],
        () => { if (choice) this.choose(choice); }, { disabled: !choice, class: ability.kind === 'special' ? 'special' : undefined, 'data-ability': ability.id });
    };
    let entries: HTMLElement[];
    if (menu.at === 'group') entries = learned.filter((a) => a.kind === menu.kind).map(entry);
    else {
      // Specials first, then the commands, then what has been learned: kinds with a name of their own open a list.
      const direct = [...choices.filter((c) => c.ability.kind === 'special'), ...choices.filter((c) => c.ability.kind === 'command')].map((c) => c.ability);
      const kinds = [...new Set(learned.map((a) => a.kind))].filter((k) => GROUP_NAMES[k]);
      entries = [
        ...[...direct, ...learned.filter((a) => !GROUP_NAMES[a.kind])].map(entry),
        ...kinds.map((kind) => button([h('span.label', {}, `${GROUP_NAMES[kind]} ▸`), h('span.text', {}, learned.filter((a) => a.kind === kind).map((a) => a.name).join(', '))], () => { this.menu = { at: 'group', kind }; this.drawPanel(); }, { 'data-group': kind })),
      ];
    }
    (entries.find((e) => !(e as HTMLButtonElement).disabled) ?? entries[0])?.setAttribute('data-first', '');
    return h('div.choices', {}, entries);
  }

  private targetList(choice: Choice): HTMLElement {
    const all = [...this.shown.enemies, ...this.shown.party].filter((a) => choice.targets?.includes(a.id));
    const light = (id: string, on: boolean) => () => { this.figures.get(id)?.classList.toggle('lit', on); };
    return h('div', {}, h('p.ask', {}, h('strong', {}, `${choice.ability.name}: `), 'choose a target'),
      h('div.choices.targets', {}, all.map((a, i) => button([h('span.label', {}, this.names[a.id]), a.side === 'party' ? h('small', {}, a.hp > 0 ? `${a.hp}/${a.maxHp} HP` : "KO'd") : bar('hp', a.hp / a.maxHp)], () => this.pick(a.id),
        { 'data-first': i === 0, 'data-target': a.id, onfocus: light(a.id, true), onblur: light(a.id, false), onmouseenter: light(a.id, true), onmouseleave: light(a.id, false) }))),
      h('p.quiet', {}, abilityText(this.app.content, choice.ability)));
  }

  private choose(choice: Choice): void {
    if (choice.targets === null) { this.give(choice); return; }
    this.menu = { at: 'target', choice, from: this.menu };
    this.drawPanel();
  }

  private pick(target: string): void {
    if (this.playing || this.menu.at !== 'target' || !this.menu.choice.targets?.includes(target)) return;
    this.give(this.menu.choice, target);
  }

  private give(choice: Choice, target?: string): void {
    const member = this.current();
    if (!member) return;
    for (const el of this.figures.values()) el.classList.remove('lit');
    this.pending.push({ actor: member.id, ability: choice.ability.id, ...(target !== undefined && { target }) });
    this.menu = { at: 'main' };
    if (this.current()) this.drawPanel(); else this.send();
  }

  /** One step back: out of a list, or to the character before. */
  back(): void {
    if (this.playing) return;
    if (this.menu.at === 'target') this.menu = this.menu.from;
    else if (this.menu.at === 'group') this.menu = { at: 'main' };
    else if (this.pending.length > 0) this.pending.pop();
    else return;
    this.drawPanel();
  }

  private send(): void {
    if (this.playing) return;
    this.playing = true;
    this.app.perform({ type: 'round', commands: this.pending });
  }

  // --- Playback ---

  play(events: readonly RunEvent[], done: () => void): void {
    const { app } = this, feed = h('div.feed', { 'aria-live': 'polite' });
    this.playing = true;
    this.skipping = false;
    this.pending = [];
    this.round.textContent = `Round ${this.shown.round + 1}`;
    for (const el of this.figures.values()) { el.classList.remove('target', 'current'); (el as HTMLButtonElement).disabled = true; }
    for (const m of this.shown.party) this.syncActor(m);
    this.panel.replaceChildren(feed, h('footer', {}, button('Skip ▸▸', () => this.skip(), { 'data-first': true })));
    this.panel.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
    let i = 0;
    const step = (): void => {
      while (i < events.length) {
        const event = events[i++]!, wait = this.skipping ? 0 : pause(event, events[i]) * SPEEDS[app.speed];
        applyEvent(this.shown, event);
        const line = logLine(app.content, this.names, event);
        if (line !== null) { app.log.push(line); feed.append(h('p', {}, line)); while (feed.childElementCount > 8) feed.firstElementChild?.remove(); }
        this.follow(event, wait > 0);
        if (wait > 0) { this.timer = setTimeout(step, wait); return; }
      }
      if (app.log.length > 600) app.log.splice(0, app.log.length - 600);
      this.banner.classList.remove('on');
      this.playing = false;
      done();
    };
    this.next = step;
    step();
  }

  private next: () => void = () => {};
  private skip(): void { if (!this.playing) return; this.skipping = true; clearTimeout(this.timer); this.next(); }

  /** Draws one event. */
  private follow(e: RunEvent, animate: boolean): void {
    const touched = 'target' in e ? e.target : 'actor' in e ? e.actor : undefined;
    const actor = [...this.shown.party, ...this.shown.enemies].find((a) => a.id === touched);
    if (actor) this.syncActor(actor);
    // A Challenge is drawn on the enemy, whoever made it.
    if (e.type === 'challenge') for (const enemy of this.shown.enemies) this.syncActor(enemy);
    if (!animate && !(e.type === 'status' || e.type === 'action')) return;
    if (e.type === 'action' || e.type === 'action-lost') {
      const special = e.type === 'action' && this.app.content.specials.some((s) => s.id === e.action);
      this.banner.textContent = `${this.names[e.actor]}: ${e.name}${e.type === 'action-lost' ? (e.reason === 'no-mp' ? ' fails, not enough MP' : ' fails, no target') : ''}`;
      this.banner.classList.toggle('special', special);
      this.banner.classList.add('on');
      this.flash(e.actor, 'acting');
    } else if (e.type === 'battle-end') {
      this.banner.textContent = e.outcome === 'won' ? 'Wave cleared' : 'The party has fallen';
      this.banner.classList.add('on');
    } else if (animate) {
      if (e.type === 'damage') { this.flash(e.target, 'hurt'); this.float(e.target, String(e.amount), e.kind === 'poison' || e.kind === 'bleed' ? 'poison' : 'damage'); }
      if (e.type === 'heal') this.float(e.target, `+${e.amount}`, 'heal');
      if (e.type === 'resisted') this.float(e.target, 'No effect', 'miss');
      if (e.type === 'status') { const b = statusBadge(this.app.content, e.status); this.float(e.target, b.short, b.tone); }
    }
  }

  private flash(id: string, name: string): void {
    const el = this.figures.get(id);
    if (!el) return;
    el.classList.remove(name);
    void el.offsetWidth;   // Restarts the animation if it is already running.
    el.classList.add(name);
  }

  private float(id: string, text: string, kind: string): void {
    const el = h(`span.float.${kind}`, { style: `--shift:${((this.figures.get(id)?.querySelectorAll('.float').length ?? 0) % 3) * 26 - 26}px` }, text);
    el.addEventListener('animationend', () => el.remove());
    this.figures.get(id)?.append(el);
  }
}
