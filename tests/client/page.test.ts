// @vitest-environment happy-dom
/** The exit test for phase 5: a full run played on the page, the game-over screen, and a save that leaves and comes back. */
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../client/app';
import { content } from '../../data/index';
import type { Content } from '../../engine/content';
import { newGame, type Game } from '../../engine/run';
import { decodeSave, encodeSave } from '../../save/format';
import { memoryStore, SAVE_KEY, type TextStore } from '../../save/store';
import { begin, clearTo, doom, easy, runOf, wipeAt } from '../run/helpers';
import { clicksFor } from './player';

let root: HTMLElement;
beforeEach(() => { document.body.innerHTML = '<div id="app"></div>'; root = document.querySelector('#app')!; });

const open = (store: TextStore, c: Content = content, seed = 'page-test'): App => { const app = new App({ content: c, root, store, newSeed: () => seed }); app.speed = 'instant'; return app; };
const holding = (game: Game): TextStore => { const store = memoryStore(); store.setItem(SAVE_KEY, encodeSave(content, game)); return store; };
const saved = (store: TextStore): Game => decodeSave(content, store.getItem(SAVE_KEY)!);
function click(selector: string): void {
  const el = document.querySelector<HTMLButtonElement>(selector);
  if (!el || el.disabled) throw new Error(`Cannot press ${selector}: ${el ? 'disabled' : 'missing'}\n${root.textContent.slice(0, 300)}`);
  el.click();
}
function press(text: string): void {
  const scope = document.querySelector('dialog') ?? root;
  const el = [...scope.querySelectorAll('button')].find((b) => b.textContent.startsWith(text));
  if (!el) throw new Error(`No button "${text}" in: ${scope.textContent.slice(0, 300)}`);
  el.click();
}
/** One round into the first boss, which no party can beat in a single round. */
function midFight(): Game {
  const app = open(holding(clearTo(easy, begin(), 14).game));
  press('Continue'); press('Start wave 15'); step(app);
  expect(app.game.run!.battle!.round).toBe(1);
  return app.game;
}
const step = (app: App): void => clicksFor(app.content, app.game).forEach(click);

/** The seed is one the scripted player wins with. A balance change can break that: try other seeds, as for tests/combat/replay.test.ts. */
describe('a full run on the page', () => {
  it('can be played from the title to the last boss, leaving and coming back on the way', () => {
    const store = memoryStore();
    let app = open(store, content, 'full-run-3');
    press('New run');
    press('Start the run');
    const phases = new Set<string>();
    let turns = 0;
    while (runOf(app.game).phase !== 'over') {
      phases.add(runOf(app.game).phase);
      // Now and then the page is closed and opened again, wherever the run happens to be.
      if (++turns % 25 === 0) {
        const before = app.game;
        press('Save & exit');
        app = open(store);
        expect(app.game).toEqual(before);
        press('Continue');
      }
      step(app);
    }
    expect(runOf(app.game)).toMatchObject({ result: 'won', wave: 90 });
    expect([...phases].sort()).toEqual(['battle', 'camp', 'reward', 'tavern', 'victory']);
    expect(root.textContent).toContain('The dungeon is beaten');
    expect(app.game.stash.length).toBeGreaterThan(0);
  }, 60_000);
});

describe('leaving and coming back', () => {
  it('returns to the same round of the same fight, which then goes the same way', () => {
    const before = midFight(), store = holding(before);
    open(store);
    press('Continue');
    press('Save & exit');
    expect(root.textContent).toContain('Saved.');
    const later = open(store);
    press('Continue');
    expect(later.game).toEqual(before);
    step(later);
    const again = open(holding(before));
    press('Continue'); step(again);
    expect(again.game).toEqual(later.game);
  });

  it('is not giving up: only that ends the run, after a warning that names what is lost', () => {
    const store = memoryStore(), app = open(store);
    press('New run'); press('Start the run');
    press('Menu'); press('Give up this run');
    expect(document.querySelector('dialog')!.textContent).toContain('counts as a wipe');
    press('Cancel');
    expect(saved(store).run!.phase).toBe('battle');
    press('Menu'); press('Give up this run'); press('Give up the run');
    expect(runOf(app.game).result).toBe('abandoned');
    expect(root.textContent).toContain('given up at wave 1');
  });
});

describe('game over', () => {
  it('shows what was dropped and where, survives a reload, and starts a new run', () => {
    const at = begin(['goblin-cleaver']);
    const store = holding(at);
    let app = open(store, doom);
    press('Continue');
    click('[data-item="goblin-cleaver"]'); click('[data-equip="red/mainHand"]');
    press('Start wave 1');
    while (runOf(app.game).phase !== 'over') step(app);
    for (const visit of ['first', 'after a reload']) {
      if (visit !== 'first') { app = open(store); app.screen = 'play'; app.render(); }
      expect(root.textContent).toContain('Game over');
      expect(root.textContent).toContain('Lying at wave 1: Goblin Cleaver');
    }
    press('New run'); press('Start the run');
    expect(runOf(app.game)).toMatchObject({ phase: 'battle', wave: 1 });
    expect(app.game.fallen).toMatchObject({ wave: 1 });
  });

  it('a later party finds the gear, and is asked what to throw away if it does not fit', () => {
    const fallen = wipeAt({ ...begin([]), stash: [] }, 1).game;
    const store = holding({ ...fallen, stash: Array.from({ length: content.run.stash.slots }, () => 'copper-circlet'), fallen: { wave: 1, items: ['goblin-cleaver'] }, run: null });
    const app = open(store, easy);
    press('New run'); press('Start the run'); press('Start wave 1');
    while (runOf(app.game).phase === 'battle') step(app);
    expect(root.textContent).toContain('You found a fallen party');
    press('Take the gear');
    expect(document.querySelector('dialog')!.textContent).toContain('Choose 1 item to throw away');
    click('dialog .stash button'); click('dialog .danger');
    expect(app.game.stash).toContain('goblin-cleaver');
    expect(app.game.stash.length).toBe(content.run.stash.slots);
    expect(app.game.fallen).toBeNull();
  });
});

describe('export and import', () => {
  it('moves a fight in progress to another browser', () => {
    const before = midFight(), app = open(holding(before));
    const text = app.exportText(), elsewhere = memoryStore(), other = open(elsewhere);
    other.importText(text);
    expect(other.game).toEqual(app.game);
    expect(saved(elsewhere)).toEqual(before);
    press('Continue');
    expect(root.textContent).toContain('Wave 15');
    expect(root.textContent).toContain('Round 2');
  });

  it('asks before replacing a save, and refuses a file that is not one', () => {
    const store = holding(begin(['copper-circlet'])), app = open(store), before = app.game;
    app.importText('{"nonsense": true}');
    expect(document.querySelector('dialog')!.textContent).toContain('cannot be loaded');
    press('×');
    app.importText(encodeSave(content, newGame()));
    press('Cancel');
    expect(app.game).toBe(before);
    app.importText(encodeSave(content, newGame()));
    press('Replace');
    expect(saved(store)).toEqual(newGame());
  });

  it('keeps an unreadable save until the player decides', () => {
    const store = memoryStore();
    store.setItem(SAVE_KEY, 'broken');
    open(store);
    expect(root.textContent).toContain('cannot be read');
    expect(store.getItem(SAVE_KEY)).toBe('broken');
    press('Delete it'); press('Delete');
    expect(saved(store)).toEqual(newGame());
  });

  it('says so when the browser will not store anything, and can still export', () => {
    const app = open({ getItem: () => null, setItem: () => { throw new Error('blocked'); } });
    press('New run'); press('Start the run');
    expect(root.textContent).toContain('Not saving');
    expect(decodeSave(content, app.exportText())).toEqual(app.game);
    press('Save & exit');
    expect(document.querySelector('dialog')!.textContent).toContain('will be lost');
  });
});
