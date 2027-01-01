/** The exit test for phase 4: a wipe, a recovery, an overwrite and a save reload, all without a screen. */
import { describe, expect, it } from 'vitest';
import { content } from '../../data/index';
import { act, frontWave, isCheckpoint, lastWave, newGame, startRun, type Game, type RunEvent } from '../../engine/run';
import { decodeSave, encodeSave } from '../../save/format';
import { autosave, exportSave, importSave, loadGame, memoryStore } from '../../save/store';
import { steadyCamp } from '../../sim/camp';
import { steadyPolicy } from '../../sim/policy';
import { playRun } from '../../sim/run';
import { begin, between, clearTo, doom, easy, fight, ofType, play, runOf, steps, variant, wipeAt, type Player } from './helpers';

const SLOTS = content.run.stash.slots;
const GEAR = ['goblin-cleaver', 'dented-breastplate', 'barrel-lid-shield', 'kitchen-shiv'];
/** A run whose party wears four items and keeps one spare in the stash. */
const geared = (from: Game = newGame(), seed = 'exit'): Game => steps(content, begin([...GEAR, 'copper-circlet'], undefined, seed, from),
  { type: 'equip', character: 'red', item: 'goblin-cleaver' }, { type: 'equip', character: 'blue', item: 'dented-breastplate' },
  { type: 'equip', character: 'blue', item: 'barrel-lid-shield' }, { type: 'equip', character: 'yellow', item: 'kitchen-shiv' }).game;
const again = (from: Game, seed = 'later'): Game => startRun(content, from, { classIds: ['barbarian', 'paladin', 'sorceress', 'ninja'], seed }).game;

describe('a wipe', () => {
  const { game, events } = wipeAt(geared(), 4);

  it('ends the run and drops everything worn at that wave', () => {
    expect(runOf(game)).toMatchObject({ phase: 'over', result: 'lost', wave: 4, battle: null });
    expect(game.fallen!.wave).toBe(4);
    expect([...game.fallen!.items].sort()).toEqual([...GEAR].sort());
    expect(Object.values(runOf(game).equipment).flatMap((e) => Object.values(e)).every((id) => id === null)).toBe(true);
    expect(events.at(-1)).toEqual({ type: 'run-end', result: 'lost', wave: 4 });
    expect(ofType(events, 'fallen-dropped')).toEqual([{ type: 'fallen-dropped', wave: 4, items: game.fallen!.items, lost: [] }]);
  });

  it('leaves the stash safe, picks from the run included', () => {
    expect(game.stash).toContain('copper-circlet');
    expect(game.stash.length).toBe(2);   // the spare, and the gear pick of wave 3
  });

  it('allows nothing more until a new run starts', () => {
    expect(() => act(content, game, { type: 'next-wave' })).toThrow(/no run in progress/);
    expect(runOf(again(game))).toMatchObject({ phase: 'start', wave: 0 });
  });

  it('giving up counts as a wipe at the wave the party had reached', () => {
    const camp = clearTo(easy, geared(), 5).game;
    expect(frontWave(content, runOf(camp))).toBe(6);
    const quit = act(content, camp, { type: 'abandon' }).game;
    expect(runOf(quit).result).toBe('abandoned');
    expect(quit.fallen).toMatchObject({ wave: 6 });
    expect(act(content, geared(), { type: 'abandon' }).game.fallen).toMatchObject({ wave: 1 });
  });
});

describe('a recovery', () => {
  const lost = wipeAt(geared(), 4).game;

  it('a later party that clears the wave gets the dropped gear into the stash', () => {
    const before = clearTo(easy, again(lost), 3).game;
    expect(before.fallen!.wave).toBe(4);
    const found = fight(easy, act(easy, before, { type: 'next-wave' }).game);
    expect(runOf(found.game).phase).toBe('recovery');
    expect(ofType(found.events, 'fallen-found')).toEqual([{ type: 'fallen-found', wave: 4, items: lost.fallen!.items }]);
    expect(() => act(easy, found.game, { type: 'take-reward', option: 'potion' })).toThrow(/Cannot take a reward/);
    const taken = act(easy, found.game, { type: 'recover' }).game;
    expect(taken.fallen).toBeNull();
    for (const id of GEAR) expect(taken.stash).toContain(id);
    expect(taken.stash.length).toBe(found.game.stash.length + GEAR.length);
    // The wave's own reward still follows.
    expect(runOf(taken)).toMatchObject({ phase: 'reward', wave: 4 });
    expect(runOf(clearTo(easy, taken, 5).game).phase).toBe('camp');
  });

  it('if it does not all fit, the player chooses what to keep', () => {
    const filler = Array(SLOTS - 2).fill('poachers-hood') as string[];
    const found = fight(easy, act(easy, clearTo(easy, again({ ...lost, stash: filler }), 3, { gear: (_c, _g, options) => ({ type: 'take-reward', option: options[0]!, discard: [options[0]!] }) }).game, { type: 'next-wave' }).game).game;
    expect(found.stash.length).toBe(SLOTS - 2);
    expect(() => act(easy, found, { type: 'recover' })).toThrow(/Choose 2 more to discard/);
    const kept = act(easy, found, { type: 'recover', discard: ['kitchen-shiv', 'poachers-hood'] }).game;
    expect(kept.stash).toHaveLength(SLOTS);
    expect(kept.stash).toContain('goblin-cleaver');
    expect(kept.stash).not.toContain('kitchen-shiv');
    expect(kept.fallen).toBeNull();
  });

  it('gear recovered and worn again is at risk again', () => {
    let game = act(easy, fight(easy, act(easy, clearTo(easy, again(lost), 3).game, { type: 'next-wave' }).game).game, { type: 'recover' }).game;
    game = play(easy, game, (run) => run.phase === 'tavern').game;
    game = act(content, game, { type: 'equip', character: 'red', item: 'goblin-cleaver' }).game;
    expect(wipeAt(game, 20).game.fallen).toEqual({ wave: 20, items: ['goblin-cleaver'] });
  });
});

describe('an overwrite', () => {
  const lost = wipeAt(geared(), 6).game;
  const second = (): Game => steps(content, again({ ...lost, stash: ['watchmans-sword', 'poachers-hood'] }),
    { type: 'equip', character: 'red', item: 'watchmans-sword' }, { type: 'equip', character: 'yellow', item: 'poachers-hood' }).game;

  it('a later party that wipes before that wave loses the old drop for good, and its own gear takes its place', () => {
    const { game, events } = wipeAt(second(), 2);
    expect(game.fallen).toEqual({ wave: 2, items: ['watchmans-sword', 'poachers-hood'] });
    expect(ofType(events, 'fallen-dropped')[0]!.lost).toEqual(lost.fallen!.items);
    for (const id of GEAR) expect(game.stash).not.toContain(id);
    // A third party finds only the second party's gear, and nothing at the old wave.
    const third = play(easy, again(game, 'third'), (run) => run.wave === 7 && run.phase === 'camp');
    expect(ofType(third.events, 'fallen-found')).toEqual([{ type: 'fallen-found', wave: 2, items: ['watchmans-sword', 'poachers-hood'] }]);
  });

  it('wiping on the fallen party\'s own wave also overwrites', () => {
    const { game } = wipeAt(second(), 6);
    expect(game.fallen).toEqual({ wave: 6, items: ['watchmans-sword', 'poachers-hood'] });
  });

  it('a party wearing nothing still loses the old drop', () => {
    expect(wipeAt(again(lost), 3).game.fallen).toBeNull();
  });

  it('a party that gets past the wave and wipes later leaves a new drop, with the old one safe in the stash', () => {
    const { game } = wipeAt(second(), 9);
    expect(game.fallen).toEqual({ wave: 9, items: ['watchmans-sword', 'poachers-hood'] });
    for (const id of GEAR) expect(game.stash).toContain(id);
  });
});

describe('a save reload', () => {
  const reload = (game: Game): Game => decodeSave(content, encodeSave(content, game));
  /** The rule the spec first had, kept as a setting. */
  const waveStart = variant((c) => { c.run.autosave = 'wave-start'; });

  it('leaving in the middle of a fight and coming back resumes at the same moment, and plays on identically', () => {
    const store = memoryStore(), tough = variant((c) => { for (const a of c.archetypes) a.curves.hp.base *= 20; });
    let game = act(tough, clearTo(easy, geared(), 5).game, { type: 'next-wave' }).game;
    for (let i = 0; i < 2; i++) game = act(tough, game, { type: 'round', commands: steadyPolicy(tough, runOf(game).battle!) }).game;
    expect(autosave(content, store, game)).toBe(true);
    const back = loadGame(content, store);
    expect(back).toEqual(game);
    expect(runOf(back)).toMatchObject({ phase: 'battle', wave: 6, result: null });
    expect(runOf(back).battle!.round).toBe(2);
    expect(back.fallen).toBeNull();
    const stayed = play(tough, game, (run) => run.phase === 'camp'), returned = play(tough, back, (run) => run.phase === 'camp');
    expect(returned.events).toEqual(stayed.events);
    expect(returned.game).toEqual(stayed.game);
  });

  it('saves in every phase, so leaving never costs anything', () => {
    const store = memoryStore();
    let game = geared();
    while (runOf(game).wave < 16) {
      expect(autosave(content, store, game), runOf(game).phase).toBe(true);
      expect(loadGame(content, store)).toEqual(game);
      game = act(easy, game, runOf(game).battle ? { type: 'round', commands: steadyPolicy(easy, runOf(game).battle!) } : between(easy, game)).game;
    }
  });

  it('with the wave-start rule, saves at the start of every wave and at the end of a run, and nowhere else', () => {
    const content = waveStart, store = memoryStore(), saved: string[] = [];
    let game = geared();
    expect(autosave(content, store, game)).toBe(false);
    const step = (g: Game): Game => { if (autosave(content, store, g)) saved.push(`${runOf(g).phase} ${runOf(g).wave} round ${runOf(g).battle?.round ?? '-'}`); return g; };
    while (runOf(game).wave < 3 || runOf(game).phase !== 'camp') {
      game = step(act(easy, game, runOf(game).battle ? { type: 'round', commands: steadyPolicy(easy, runOf(game).battle!) } : between(easy, game)).game);
    }
    game = step(fight(doom, step(act(doom, game, { type: 'next-wave' }).game)).game);
    expect(saved).toEqual(['battle 1 round 0', 'battle 2 round 0', 'battle 3 round 0', 'battle 4 round 0', 'over 4 round -']);
    expect(loadGame(content, store)).toEqual(game);
  });

  it('with the wave-start rule, reloading in the middle of a wave resumes that wave from its start, and the same commands give the same result', () => {
    const content = waveStart, store = memoryStore();
    let game = act(easy, clearTo(easy, geared(), 4).game, { type: 'next-wave' }).game;
    autosave(content, store, game);
    const tough = variant((c) => { for (const a of c.archetypes) a.curves.hp.base *= 20; });
    game = act(tough, clearTo(tough, game, 5).game, { type: 'next-wave' }).game;
    expect(autosave(content, store, game)).toBe(true);
    const start = game, commands = [], events: RunEvent[] = [];
    for (let i = 0; i < 2; i++) {
      commands.push(steadyPolicy(tough, runOf(game).battle!));
      const step = act(tough, game, { type: 'round', commands: commands[i]! });
      game = step.game; events.push(...step.events);
      expect(autosave(content, store, game)).toBe(false);
    }
    expect(runOf(game).battle!.round).toBe(2);
    let loaded = loadGame(content, store);
    expect(loaded).toEqual(start);
    expect(runOf(loaded)).toMatchObject({ phase: 'battle', wave: 6 });
    expect(runOf(loaded).battle!.round).toBe(0);
    const replayed: RunEvent[] = [];
    for (const c of commands) { const step = act(tough, loaded, { type: 'round', commands: c }); loaded = step.game; replayed.push(...step.events); }
    expect(replayed).toEqual(events);
    expect(loaded).toEqual(game);
  });

  it('keeps the offers the same after a reload, so a reward cannot be rerolled', () => {
    const start = act(easy, clearTo(easy, geared(), 2).game, { type: 'next-wave' }).game;
    const offers = (g: Game) => runOf(fight(easy, g).game).offers;
    expect(offers(reload(start))).toEqual(offers(start));
    expect(offers(start)[0]!.kind).toBe('gear');
  });

  it('a wipe is saved at once, with the stash and the drop', () => {
    const store = memoryStore(), lost = wipeAt(geared(), 4).game;
    expect(autosave(content, store, lost)).toBe(true);
    const loaded = loadGame(content, store);
    expect(loaded.fallen).toEqual(lost.fallen);
    expect(loaded.stash).toEqual(lost.stash);
    expect(runOf(clearTo(easy, again(loaded), 3).game).phase).toBe('camp');
  });

  it('saves after every action unless run.json says wave-start', () => {
    expect(content.run.autosave).toBe('every-action');
    expect(isCheckpoint(content, clearTo(easy, geared(), 2).game)).toBe(true);
    expect(isCheckpoint(waveStart, clearTo(easy, geared(), 2).game)).toBe(false);
  });

  it('survives a save and reload in every phase', () => {
    const seen = new Set<string>();
    let game = geared();
    while (runOf(game).phase !== 'over') {
      seen.add(runOf(game).phase);
      game = reload(game);
      game = act(easy, game, runOf(game).battle ? { type: 'round', commands: steadyPolicy(easy, runOf(game).battle!) } : runOf(game).wave === 17 && runOf(game).phase === 'camp' ? { type: 'abandon' } : between(easy, game)).game;
    }
    expect(reload(game)).toEqual(game);
    expect([...seen].sort()).toEqual(['battle', 'camp', 'reward', 'start', 'tavern']);
  });

  it('exports and imports through a file', () => {
    const here = memoryStore(), there = memoryStore(), lost = wipeAt(geared(), 4).game;
    expect(loadGame(content, there)).toEqual(newGame());
    autosave(content, here, lost);
    const file = exportSave(content, here);
    expect(importSave(content, there, file)).toEqual(lost);
    expect(loadGame(content, there)).toEqual(lost);
  });

  it('refuses a file it cannot continue, and keeps the save it had', () => {
    const store = memoryStore(), good = act(easy, geared(), { type: 'next-wave' }).game;
    autosave(content, store, good);
    const broken = (change: (g: Game) => void): string => { const g = structuredClone(good); change(g); return encodeSave(content, g); };
    for (const [text, why] of [
      ['not json', /not JSON/],
      ['{"format":"something-else","version":1,"game":{}}', /cannot|not a Superdungeon save/],
      [encodeSave(content, good).replace('"version":1', '"version":2'), /version/],
      [broken((g) => { g.stash.push('sword-of-cheating'); }), /unknown item/],
      [broken((g) => { g.stash = Array(SLOTS + 1).fill('kitchen-shiv'); }), /limit is/],
      [broken((g) => { g.run!.party[0]!.classId = 'knight'; }), /unknown class/],
      [broken((g) => { g.run!.equipment['green']!.mainHand = 'goblin-cleaver'; }), /cannot wear/],
      [broken((g) => { g.run!.battle = null; }), /disagree/],
      [broken((g) => { g.run!.battleRng = [1, 2, 3] as never; }), /battleRng/],
      [broken((g) => { g.run!.tents = 5; }), /Tents/],
    ] as const) expect(() => importSave(content, store, text), text.slice(0, 40)).toThrow(why);
    expect(loadGame(content, store)).toEqual(good);
  });
});

describe('a whole run', () => {
  /** Wears a new item if someone can and it adds more than what they have there. Otherwise keeps it while there is room. */
  const dresser: Player = {
    gear: (c, game, options) => {
      const worth = (id: string | null): number => (id === null ? 0 : (Object.values(c.items.find((i) => i.id === id)!.bonuses) as number[]).reduce((a, b) => a + b, 0));
      for (const option of options) for (const m of runOf(game).party) {
        const slot = c.items.find((i) => i.id === option)!.slot;
        if (worth(option) <= worth(runOf(game).equipment[m.id]![slot])) continue;
        const action = { type: 'take-reward', option, equip: { character: m.id }, discard: game.stash.slice(SLOTS - 2) } as const;
        try { act(c, game, action); return action; } catch { /* this class cannot wear it */ }
      }
      return { type: 'take-reward', option: options[0]!, discard: game.stash.length >= SLOTS ? [options[0]!] : [] };
    },
  };

  it('matches the simulator wave for wave when the gear is left in the stash', () => {
    const classIds = ['paladin', 'monk', 'shaman', 'bishop'];
    for (const seed of ['sim-test', 'b']) {
      const sim = playRun(content, { classIds, seed, policy: steadyPolicy, between: 'run-rules', camp: steadyCamp });
      const run = play(content, begin([], classIds, seed), (r) => r.phase === 'victory');
      const battle = new Set(sim.events.map((e) => e.type));
      expect(run.events.filter((e) => battle.has(e.type as never))).toEqual(sim.events);
      expect(runOf(run.game).phase).toBe(sim.cleared === lastWave(content) ? 'victory' : 'over');
    }
  });

  it('plays all 90 waves with gear, through a save and reload after every action, and replays identically', () => {
    const store = memoryStore();
    const whole = (): { game: Game; events: RunEvent[]; saves: number } => {
      const events: RunEvent[] = [];
      let game = begin([], ['paladin', 'monk', 'shaman', 'bishop'], 'whole-run'), saves = 0;
      while (runOf(game).phase !== 'victory' && runOf(game).phase !== 'over') {
        const step = act(easy, game, runOf(game).battle ? { type: 'round', commands: steadyPolicy(easy, runOf(game).battle!) } : between(easy, game, dresser));
        events.push(...step.events);
        game = step.game;
        if (autosave(content, store, game)) { saves++; game = loadGame(content, store); }
      }
      return { game, events, saves };
    };
    const first = whole();
    expect(runOf(first.game)).toMatchObject({ phase: 'victory', wave: 90 });
    expect(first.saves).toBeGreaterThan(250);
    expect(ofType(first.events, 'reward').filter((e) => e.kind === 'gear')).toHaveLength(36);
    const worn = Object.values(runOf(first.game).equipment).flatMap((e) => Object.values(e)).filter((id) => id !== null);
    expect(worn.length).toBeGreaterThanOrEqual(12);
    expect(first.game.stash.length).toBeLessThanOrEqual(SLOTS);
    const second = whole();
    expect(second.events).toEqual(first.events);
    expect(second.game).toEqual(first.game);

    // At the end the stash opens once more. Whatever is still worn when the run is finished is gone.
    const keep = worn[0]!, owner = Object.entries(runOf(first.game).equipment).find(([, e]) => Object.values(e).includes(keep))!;
    const slot = Object.entries(owner[1]).find(([, id]) => id === keep)![0] as 'mainHand';
    const packed = act(content, first.game, { type: 'unequip', character: owner[0], slot, discard: first.game.stash.slice(SLOTS - 1) }).game;
    const done = act(content, packed, { type: 'finish' });
    expect(runOf(done.game)).toMatchObject({ phase: 'over', result: 'won' });
    expect(done.game.stash).toContain(keep);
    expect(done.game.fallen).toBeNull();
    expect(ofType(done.events, 'gear-lost')[0]!.items).toHaveLength(worn.length - 1);
    expect(autosave(content, store, done.game)).toBe(true);
  });
});
