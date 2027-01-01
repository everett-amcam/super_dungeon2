/**
 * The page as a whole: which screen is up, saving, and the menu. Every change to the game goes
 * through `perform`, which hands an action to the engine, saves, and shows what came back.
 */
import type { Content } from '../engine/content';
import { wornItems } from '../engine/gear';
import { act, frontWave, newGame, partyNow, runActive, startRun, type Game, type RunAction, type RunEvent, type RunState } from '../engine/run';
import { decodeSave, encodeSave } from '../save/format';
import { autosave, exportSave, importSave, loadGame, SAVE_KEY, type TextStore } from '../save/store';
import { BattleScreen } from './battle';
import { betweenScreen, chooseDiscards } from './between';
import { arrowKeys, button, closeDialogs, confirmDialog, h, openDialog } from './dom';
import { openHelp } from './help';
import { selectScreen } from './select';
import { capital, className, itemName, list, plural, waveInWorld, worldAt } from './text';
import { worldStyle } from './art';
import { SPEEDS, type Speed } from './playback';

export interface AppOptions {
  content: Content;
  root: HTMLElement;
  store: TextStore;
  /** A fresh seed for each run. The engine never makes its own. */
  newSeed: () => string;
}
const SETTINGS_KEY = 'superdungeon-reborn.settings';

export class App {
  readonly content: Content;
  readonly root: HTMLElement;
  readonly store: TextStore;
  private readonly newSeed: () => string;
  game: Game = newGame();
  screen: 'title' | 'select' | 'play' = 'title';
  speed: Speed = 'normal';
  /** What the last action did, for the screen that follows it. Not saved. */
  events: RunEvent[] = [];
  /** The battle log, newest last. Not saved. */
  readonly log: string[] = [];
  private battle: BattleScreen | null = null;
  /** Set when the saved game cannot be read. It stays in storage until the player decides. */
  private unreadable: string | null = null;
  private saveFailed = false;
  private notice: string | null = null;

  constructor(options: AppOptions) {
    ({ content: this.content, root: this.root, store: this.store, newSeed: this.newSeed } = options);
    const speed = this.read(SETTINGS_KEY);
    if (speed !== null && speed in SPEEDS) this.speed = speed as Speed;
    // Read once, here: the page then owns the game and writes it after every action.
    try { this.game = loadGame(this.content, this.store); } catch (error) { this.unreadable = message(error); }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) this.battle?.back();
      else arrowKeys(e);
    });
    // Two tabs on one save would overwrite each other's progress, so the older one stops.
    window.addEventListener('storage', (e) => { if (e.key === SAVE_KEY || e.key === null) this.superseded(); });
    this.render();
  }

  get run(): RunState { if (!this.game.run) throw new Error('No run'); return this.game.run; }

  // --- Acting ---

  /** Applies an action. If it would overflow the stash, asks what to throw away first. */
  perform(action: RunAction): void {
    const over = 'discard' in action || action.type === 'round' ? null : this.overflow(action);
    if (over) { chooseDiscards(this, over.pool, over.count, (discard) => this.perform({ ...action, discard } as RunAction)); return; }
    const before = this.game.run?.battle ?? null;
    let step;
    // The screens only offer what is allowed, so a refusal is a bug. Say so rather than freeze.
    try { step = act(this.content, this.game, action); } catch (error) { this.render(); openDialog('That did not work', () => [h('p', {}, message(error))]); return; }
    this.game = step.game;
    this.events = step.events;
    this.save();
    if (action.type === 'next-wave') { this.battle?.stop(); this.battle = null; }
    if (before && action.type === 'round' && this.battle) this.battle.play(step.events, () => this.render());
    else this.render();
  }

  /** What the engine says a party would look like after an action, for previews of gear and consumables. Nothing random goes through here. */
  preview(action: Exclude<RunAction, { type: 'round' } | { type: 'next-wave' }>): Game {
    const { run } = this.content;
    return act({ ...this.content, run: { ...run, stash: { slots: Number.MAX_SAFE_INTEGER } } }, this.game, action).game;
  }

  private overflow(action: RunAction): { pool: string[]; count: number } | null {
    if (!['recover', 'take-reward', 'equip', 'unequip', 'change-class'].includes(action.type)) return null;
    const pool = this.preview(action as { type: 'recover' }).stash, count = pool.length - this.content.run.stash.slots;
    return count > 0 ? { pool, count } : null;
  }

  begin(classIds: string[]): void {
    const step = startRun(this.content, this.game, { classIds, seed: this.newSeed() });
    this.game = step.game;
    this.events = step.events;
    this.log.length = 0;
    this.screen = 'play';
    // With nothing in the stash there is nothing to prepare, so the first wave starts at once.
    if (this.game.stash.length === 0) { this.perform({ type: 'next-wave' }); return; }
    this.save();
    this.render();
  }

  // --- Saving ---

  private read(key: string): string | null { try { return this.store.getItem(key); } catch { return null; } }

  private save(): void {
    try { autosave(this.content, this.store, this.game); this.saveFailed = false; } catch { this.saveFailed = true; }
  }

  setSpeed(speed: Speed): void {
    this.speed = speed;
    try { this.store.setItem(SETTINGS_KEY, speed); } catch { /* The setting lasts until the page closes. */ }
  }

  /** The save as text. If storage is refusing writes, the game in memory is the newer one. */
  exportText(): string { return this.saveFailed ? encodeSave(this.content, this.game) : exportSave(this.content, this.store); }

  download(text: string = this.exportText(), name = 'superdungeon-save.json'): void {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    h('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  /** Reads an export file, and asks before it replaces anything. */
  importText(text: string): void {
    let incoming: Game;
    try { incoming = decodeSave(this.content, text); } catch (error) { openDialog('This file cannot be loaded', () => [h('p', {}, message(error)), h('p', {}, 'Your current save has not been changed.')]); return; }
    const replace = (): void => {
      try { importSave(this.content, this.store, text); this.saveFailed = false; } catch { this.saveFailed = true; }
      this.game = incoming;
      this.unreadable = null;
      this.toTitle('Save loaded.');
    };
    const holds = (g: Game): boolean => runActive(g) || g.stash.length > 0 || g.fallen !== null;
    if (!holds(this.game) && this.unreadable === null) { replace(); return; }
    confirmDialog('Replace your save?', [`In the file: ${this.summary(incoming)}`, `Lost if you go on: ${this.unreadable === null ? this.summary(this.game) : 'the save that could not be read'}`], 'Replace', replace, true);
  }

  private pickFile(): void {
    const input = h('input', { type: 'file', accept: '.json,application/json' }) as HTMLInputElement;
    input.addEventListener('change', () => { void input.files?.[0]?.text().then((text) => this.importText(text)); });
    input.click();
  }

  private superseded(): void {
    this.battle?.stop();
    closeDialogs();
    this.root.replaceChildren(h('main.title', {}, h('div.window', {}, h('h2', {}, 'The game moved on in another tab'), h('p', {}, 'Play in one tab at a time. Reload to continue here from the latest save.'), button('Reload', () => location.reload(), { class: 'primary' }))));
  }

  // --- Leaving ---

  toTitle(notice: string | null = null): void {
    this.battle?.stop();
    this.battle = null;
    closeDialogs();
    this.notice = notice;
    this.screen = 'title';
    this.render();
  }

  /** Every action is already saved, so leaving is only a change of screen. */
  saveAndExit(): void {
    if (!this.saveFailed) { this.toTitle('Saved. You can close the page and continue from this exact spot.'); return; }
    confirmDialog('This browser is not saving', ['Your progress will be lost when the page closes. Export the save first, and import it when you come back.'], 'Export and exit', () => { this.download(); this.toTitle('Exported. Import the file to continue.'); });
  }

  private giveUp(): void {
    const { run } = this, worn = Object.values(run.equipment).flatMap(wornItems), wave = frontWave(this.content, run), old = this.game.fallen;
    confirmDialog('Give up this run?', [
      'This ends the run for good and counts as a wipe. To take a break, use Save & exit instead.',
      worn.length ? `Everything worn falls at wave ${wave}: ${list(worn.map((id) => itemName(this.content, id)))}. A later party that clears that wave gets it back.` : 'Nobody is wearing anything, so no gear is dropped.',
      old && `The gear lying at wave ${old.wave} will be lost for good: ${list(old.items.map((id) => itemName(this.content, id)))}.`,
      'The stash is kept.',
    ], 'Give up the run', () => { this.battle?.stop(); this.battle = null; this.screen = 'play'; this.perform({ type: 'abandon' }); }, true);
  }

  openMenu(): void {
    const { run } = this;
    openDialog('Menu', (close) => [
      h('div.stack', { 'data-nav': true },
        button('Back to the game', close, { 'data-first': true }),
        button('Save & exit', () => { close(); this.saveAndExit(); }, { class: 'primary' }),
        button('Guide', () => { close(); openHelp(this.content); }),
        button('Battle log', () => { close(); this.openLog(); }),
        button('Export the save to a file', () => this.download())),
      this.speedPicker(),
      h('p.quiet', {}, `Run seed: ${run.seed}`),
      runActive(this.game) && run.phase !== 'victory' && h('div.stack.apart', {}, button('Give up this run…', () => { close(); this.giveUp(); }, { class: 'danger' })),
    ]);
  }

  private speedPicker(): HTMLElement {
    const row = h('div.row', { role: 'group', 'aria-label': 'Battle speed' }, 'Battle speed');
    for (const speed of Object.keys(SPEEDS) as Speed[]) {
      row.append(button(capital(speed), () => {
        this.setSpeed(speed);
        for (const b of row.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.textContent === capital(speed)));
      }, { 'aria-pressed': String(this.speed === speed) }));
    }
    return row;
  }

  openLog(): void {
    const dialog = openDialog('Battle log', () => [h('div.log', { tabindex: '0', 'data-first': true }, this.log.length ? this.log.map((line) => h(line.startsWith('Round ') || line.startsWith('Wave ') ? 'p.mark' : 'p', {}, line)) : h('p', {}, 'Nothing has happened since the page was opened.'))], { wide: true });
    const log = dialog.querySelector('.log');
    if (log) log.scrollTop = log.scrollHeight;
  }

  // --- Drawing ---

  render(): void {
    if (this.screen === 'play' && this.game.run?.battle) {
      if (!this.battle) this.battle = new BattleScreen(this);
      this.battle.show(this.game.run.battle);
      return;
    }
    this.battle = null;
    if (this.screen === 'play' && this.game.run) this.root.replaceChildren(betweenScreen(this));
    else if (this.screen === 'select') this.root.replaceChildren(selectScreen(this));
    else this.root.replaceChildren(this.titleScreen());
    this.root.querySelector<HTMLElement>('[data-first]')?.focus();
    window.scrollTo(0, 0);
  }

  /** The strip at the top of every screen in a run. */
  topBar(middle: string): HTMLElement {
    const { run } = this, world = worldAt(this.content, run.wave);
    return h('header.top', {},
      h('div.where', {}, h('strong', {}, run.wave === 0 ? 'Before the first wave' : world.name), run.wave > 0 && h('span', {}, `Wave ${run.wave} (${waveInWorld(this.content, run.wave)} of ${this.content.waves.wavesPerWorld})`), middle && h('span', {}, middle)),
      this.saveFailed && h('span.warn', { role: 'alert' }, 'Not saving: this browser is blocking storage'),
      h('div.row', {}, button('Guide', () => openHelp(this.content)), button('Menu', () => this.openMenu()), run.phase !== 'over' && button('Save & exit', () => this.saveAndExit(), { class: 'primary' })));
  }

  private summary(game: Game): string {
    const { run } = game, parts: string[] = [];
    if (run && runActive(game)) parts.push(`${run.wave === 0 ? 'a run about to start' : `a run at wave ${run.wave}${run.battle ? `, round ${run.battle.round + 1}` : ''}`} with ${list(partyNow(run).map((m) => className(this.content, m.classId)))}`);
    else parts.push('no run in progress');
    parts.push(`${plural(game.stash.length, 'item')} in the stash`);
    if (game.fallen) parts.push(`${plural(game.fallen.items.length, 'item')} lying at wave ${game.fallen.wave}`);
    return `${parts.join('. ')}.`;
  }

  private titleScreen(): HTMLElement {
    const active = runActive(this.game), { stash, fallen } = this.game;
    const world = active ? worldAt(this.content, this.run.wave).id : this.content.waves.worlds[0]!.id;
    const choices = this.unreadable !== null
      ? [
        h('p.warn', { role: 'alert' }, `Your saved game cannot be read. ${this.unreadable}`),
        button('Download the save as it is', () => this.download(this.read(SAVE_KEY) ?? '', 'superdungeon-save-unreadable.json')),
        button('Delete it and start over', () => confirmDialog('Delete the save?', ['The stash and the run in it are gone for good. Download it first if you may want it later.'], 'Delete', () => { this.unreadable = null; this.game = newGame(); this.save(); this.render(); }, true), { class: 'danger' }),
      ]
      : [
        active && button('Continue', () => { this.screen = 'play'; this.render(); }, { class: 'primary big', 'data-first': true }),
        !active && button('New run', () => { this.screen = 'select'; this.render(); }, { class: 'primary big', 'data-first': true }),
        (active || stash.length > 0 || fallen) && h('p', {}, `Saved: ${this.summary(this.game)}`),
      ];
    return h('main.title', { style: worldStyle(world) },
      h('h1', {}, 'Superdungeon', h('small', {}, 'Reborn')),
      h('div.window.stack', { 'data-nav': true },
        this.notice && h('p.good', { role: 'status' }, this.notice),
        this.saveFailed && h('p.warn', { role: 'alert' }, 'This browser is blocking storage, so the game cannot save itself. Export the save before you close the page.'),
        ...choices,
        button('Guide', () => openHelp(this.content)),
        this.unreadable === null && button('Export save', () => this.download()),
        button('Import save', () => this.pickFile()),
        active && button('Give up the run…', () => this.giveUp(), { class: 'danger' })),
      h('p.quiet', {}, 'A playtest build with placeholder art. Saves stay in this browser: use Export to move them.'));
  }
}

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));
