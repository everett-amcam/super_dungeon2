/**
 * The only source of randomness in the engine: sfc32, seeded from a string or number.
 * The state is four unsigned 32-bit integers, so it survives JSON in a save file and
 * a reloaded save continues with exactly the same rolls.
 */
export type RngState = readonly [number, number, number, number];

export class Rng {
  private constructor(private a: number, private b: number, private c: number, private d: number) {}

  static fromSeed(seed: string | number): Rng {
    const text = String(seed);
    // xmur3-style string hash, expanded to four words.
    let h = 1779033703 ^ text.length;
    for (let i = 0; i < text.length; i++) {
      h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    const word = (): number => {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return (h ^= h >>> 16) >>> 0;
    };
    const rng = new Rng(word(), word(), word(), word());
    for (let i = 0; i < 12; i++) rng.nextUint32();
    return rng;
  }

  static fromState(state: RngState): Rng {
    if (state.length !== 4 || state.some((n) => !Number.isInteger(n) || n < 0 || n > 0xffffffff)) {
      throw new Error('Invalid RNG state: expected four unsigned 32-bit integers');
    }
    return new Rng(state[0], state[1], state[2], state[3]);
  }

  state(): RngState {
    return [this.a, this.b, this.c, this.d];
  }

  nextUint32(): number {
    const t = (((this.a + this.b) >>> 0) + this.d) >>> 0;
    this.d = (this.d + 1) >>> 0;
    this.a = (this.b ^ (this.b >>> 9)) >>> 0;
    this.b = (this.c + (this.c << 3)) >>> 0;
    this.c = ((this.c << 21) | (this.c >>> 11)) >>> 0;
    this.c = (this.c + t) >>> 0;
    return t;
  }

  /** Uniform in [0, 1). */
  float(): number {
    return this.nextUint32() / 0x1_0000_0000;
  }

  /** Uniform in [min, max). */
  range(min: number, max: number): number {
    return min + this.float() * (max - min);
  }

  /** Uniform integer from 0 to bound - 1, without modulo bias. */
  int(bound: number): number {
    if (!Number.isInteger(bound) || bound < 1 || bound > 0xffffffff) throw new Error(`Invalid bound: ${bound}`);
    const limit = 0x1_0000_0000 - (0x1_0000_0000 % bound);
    let n = this.nextUint32();
    while (n >= limit) n = this.nextUint32();
    return n % bound;
  }

  chance(probability: number): boolean {
    return this.float() < probability;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Cannot pick from an empty list');
    return items[this.int(items.length)] as T;
  }
}
