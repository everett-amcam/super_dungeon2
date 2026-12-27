import { describe, expect, it } from 'vitest';
import { Rng } from '../engine/rng';

const draw = (rng: Rng, n: number): number[] => Array.from({ length: n }, () => rng.nextUint32());

describe('seeded random generator', () => {
  it('gives the same sequence for the same seed, and a different one for another seed', () => {
    expect(draw(Rng.fromSeed('run-1'), 1000)).toEqual(draw(Rng.fromSeed('run-1'), 1000));
    expect(draw(Rng.fromSeed('run-1'), 10)).not.toEqual(draw(Rng.fromSeed('run-2'), 10));
  });

  it('continues identically after its state goes through a save file', () => {
    const rng = Rng.fromSeed(12345);
    draw(rng, 37);
    const save = JSON.stringify({ wave: 4, rng: rng.state() });
    const uninterrupted = draw(rng, 500);
    const reloaded = Rng.fromState(JSON.parse(save).rng);
    expect(draw(reloaded, 500)).toEqual(uninterrupted);
  });

  it('keeps every roll type in step after a reload', () => {
    const play = (rng: Rng) => Array.from({ length: 200 }, () => [rng.float(), rng.range(1.5, 1.95), rng.int(100), rng.chance(0.7), rng.pick(['a', 'b', 'c'])]);
    const rng = Rng.fromSeed('mixed');
    play(rng);
    const copy = Rng.fromState(rng.state());
    expect(play(copy)).toEqual(play(rng));
  });

  // If this fails, the algorithm changed and every existing save would replay differently.
  it('still produces the sequence that existing saves rely on', () => {
    expect(draw(Rng.fromSeed('superdungeon'), 4)).toMatchInlineSnapshot(`
      [
        1663933607,
        1811009321,
        189167074,
        679437620,
      ]
    `);
  });

  it('stays in range and covers it evenly', () => {
    const rng = Rng.fromSeed('spread');
    const counts = new Array<number>(10).fill(0);
    for (let i = 0; i < 100_000; i++) counts[rng.int(10)]!++;
    for (const c of counts) expect(Math.abs(c - 10_000)).toBeLessThan(500);
    for (let i = 0; i < 10_000; i++) {
      const roll = rng.range(1.5, 1.95);
      expect(roll).toBeGreaterThanOrEqual(1.5);
      expect(roll).toBeLessThan(1.95);
    }
  });

  it('rejects a corrupted state', () => {
    expect(() => Rng.fromState([1, 2, 3] as never)).toThrow();
    expect(() => Rng.fromState([1, 2, 3, -4])).toThrow();
    expect(() => Rng.fromState([1, 2, 3, 0.5])).toThrow();
  });
});
