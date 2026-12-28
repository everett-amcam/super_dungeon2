import { describe, expect, it } from 'vitest';
import { content } from '../data/index';
import { createParty, recoverParty } from '../engine/party';
import { steadyCamp } from '../sim/camp';
import { emptyTally, mergeTally, tallyRun, tallyWave } from '../sim/collect';
import { steadyPolicy } from '../sim/policy';
import { playRun, type RunOptions } from '../sim/run';

const hurt = () => createParty(content, ['barbarian', 'valkyrie', 'sorceress', 'bishop'], 10).map((p, i) => ({ ...p, hp: i === 3 ? 0 : Math.round(p.maxHp / 2), mp: 0 }));

describe('recovery between waves', () => {
  it('heals the living, restores MP, and revives only when it says so', () => {
    const party = hurt();
    const healed = recoverParty(party, { hpShare: 0.1 });
    expect(healed.map((p) => p.hp)).toEqual(party.map((p) => (p.hp > 0 ? p.hp + Math.round(p.maxHp * 0.1) : 0)));
    expect(recoverParty(party, { mpShare: 0.5 }).map((p) => p.mp)).toEqual(party.map((p) => (p.hp > 0 ? Math.round(p.maxMp * 0.5) : 0)));
    const revived = recoverParty(party, { reviveHpShare: 0.33 });
    expect(revived[3]!.hp).toBe(Math.round(party[3]!.maxHp * 0.33));
    expect(revived.slice(0, 3)).toEqual(party.slice(0, 3));
    for (const p of recoverParty(party, { hpShare: 1, mpShare: 1 })) { expect(p.hp).toBeLessThanOrEqual(p.maxHp); expect(p.mp).toBeLessThanOrEqual(p.maxMp); }
  });

  it('the scripted player revives the fallen when a Scroll is offered, and pitches the Tent before a boss only if it helps', () => {
    const scroll = content.run.consumables.find((c) => c.restores.reviveHpShare !== undefined)!.id, all = content.run.consumables.map((c) => c.id);
    expect(steadyCamp(content, hurt(), { offered: all, tents: 0, bossNext: false })).toEqual({ consumable: scroll, tent: false });
    expect(steadyCamp(content, hurt(), { offered: all.filter((id) => id !== scroll), tents: 0, bossNext: false }).consumable).not.toBe(scroll);
    expect(steadyCamp(content, hurt(), { offered: [], tents: 1, bossNext: false })).toEqual({ tent: true });
    const fresh = createParty(content, ['barbarian', 'valkyrie', 'sorceress', 'bishop'], 10);
    expect(steadyCamp(content, fresh, { offered: [], tents: 1, bossNext: true }).tent).toBe(false);
  });
});

describe('a run under the run rules', () => {
  const run: RunOptions = { classIds: ['paladin', 'monk', 'shaman', 'bishop'], seed: 'sim-test', policy: steadyPolicy, between: 'run-rules' };
  const first = playRun(content, run);

  it('replays identically from its seed', () => {
    const second = playRun(content, run);
    expect(second.events).toEqual(first.events);
    expect(second.waves).toEqual(first.waves);
  });

  it('offers a consumable after every wave that is neither a gear wave nor a boss, and never holds more than the Tent limit', () => {
    const { wavesPerWorld, rewards } = content.waves;
    let tents = content.run.tent.startWith;
    for (const w of first.waves.slice(1)) {
      const before = (w.wave - 1) % wavesPerWorld;
      expect(w.consumable !== undefined, `before wave ${w.wave}`).toBe(before !== 0 && !rewards.gearWaves.includes(before));
      if (before === 0) tents = Math.min(content.run.tent.max, tents + content.run.tent.perTavern);
      if (w.tent) tents--;
      expect(tents).toBeGreaterThanOrEqual(0);
    }
  });

  it('adds up the same whether tallied in one piece or several', () => {
    const last = content.waves.worlds.length * content.waves.wavesPerWorld;
    const one = emptyTally(last), parts = [emptyTally(last), emptyTally(last)];
    for (let i = 0; i < 4; i++) {
      for (const tally of [one, parts[i % 2]!]) tallyRun(tally, playRun(content, { ...run, seed: `t-${i}`, observe: (start, events) => tallyWave(content, tally, start, events) }));
    }
    const merged = mergeTally(parts[0]!, parts[1]!);
    expect(merged.runs).toBe(4);
    expect(merged.cleared).toEqual(one.cleared);
    expect(merged.waves.map((w) => w.entered)).toEqual(one.waves.map((w) => w.entered));
    expect(Object.keys(merged.kills).sort()).toEqual(Object.keys(one.kills).sort());
    expect(merged.cleared.reduce((a, b) => a + b, 0)).toBe(4);
  });
});
