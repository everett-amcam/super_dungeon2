import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { content } from '../data/index';
import { findViolations } from './engine-guard';

const classNames = new Set(content.classes.map((c) => c.id));
const root = new URL('../', import.meta.url);

describe('engine stays headless and seeded', () => {
  const files = readdirSync(new URL('engine/', root), { recursive: true, encoding: 'utf8' }).map((f) => `engine/${f.replaceAll('\\', '/')}`).filter((f) => /\.[cm]?[jt]sx?$/.test(f));

  it('finds engine files to check', () => expect(files.length).toBeGreaterThan(0));
  it.each(files)('%s follows the rules', (file) => {
    expect(findViolations(file, readFileSync(new URL(file, root), 'utf8'), classNames)).toEqual([]);
  });
});

describe('the guard itself', () => {
  const check = (source: string) => findViolations('engine/sample.ts', source, classNames);

  it.each([
    ['Three.js', `import { Scene } from 'three';`],
    ['Three.js types', `import type { Scene } from 'three';`],
    ['client code', `import { draw } from '../client/draw';`],
    ['data values', `import { content } from '../data/index';`],
    ['a re-export', `export * from 'three';`],
    ['a dynamic import', `const t = await import('three');`],
    ['the DOM', `document.querySelector('#app');`],
    ['the DOM through globalThis', `globalThis.document;`],
    ['a timer', `setTimeout(() => {}, 100);`],
    ['the clock', `const now = Date.now();`],
    ['Math.random', `const r = Math.random();`],
    ['Math.random without a call', `const f = Math.random;`],
    ['Math["random"]', `const r = Math['random']();`],
    ['destructured random', `const { random } = Math;`],
    ['aliased Math', `const M = Math; M.random();`],
    ['a class name', `if (actor.classId === 'barbarian') {}`],
    ['a capitalised class name', `const isMonk = name === 'Monk';`],
  ])('rejects %s', (_label, source) => expect(check(source)).not.toEqual([]));

  it('allows ordinary engine code', () => {
    expect(check(`
      // Math.random and document are fine in a comment
      import { Rng } from './rng';
      import type { ClassDef } from '../data/schema';
      export const f = (r: Rng, c: ClassDef) => Math.max(1, Math.round(r.float() * c.hp.base));
      export const event = { document: 'a property name', location: 1 };
    `)).toEqual([]);
  });
});
