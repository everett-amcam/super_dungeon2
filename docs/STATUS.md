# Status

Last updated 2026-12-27. Rett has settled the combat questions that blocked phase 2 (combat engine), so it can begin. It has not started. The rest of phase 1 (numbers and data) is drafted and waiting for Rett's review.

## Start here

1. `docs/SPEC.md`: the design. Source of truth.
2. `docs/DECISIONS.md`: what is confirmed, provisional and open. Check whether Rett has answered anything since.
3. `docs/CURRENT_GAME.md`: how the original behaves. You should not need to read `game.js`.
4. `docs/NUMBERS.md` and `docs/tables/`: the balance proposal.

## Run it

Needs Node 22.12 or newer.

```
npm install
npm run check      # types, tests, and generated tables up to date
npm run tables     # rewrite docs/tables after a data change
npm run fit        # print enemy HP curves that meet the targets
npm run dev        # placeholder page only
```

## What exists

| Path | Contents |
| --- | --- |
| `engine/rng.ts` | Seeded generator with a saveable state |
| `engine/stats.ts` | Character stats at a level, enemy stats at a wave |
| `engine/damage.ts` | The damage formulas, as pure functions |
| `data/*.json` | Classes, abilities, combat rules, enemies, waves, targets, proficiencies, 75 items |
| `data/schema.ts`, `data/index.ts` | Zod schemas, and the loader that checks every file |
| `sim/` | Table generator, HP fitting, gear sums, and recorded numbers from the original game |
| `tests/` | Determinism, engine guard, data and targets, match with the original game |
| `tools/legacy/` | Runs the original `game.js` headless. Needs a path to it. It is not in this repository |
| `client/`, `assets/`, `tools/blender/` | Placeholders |

## Rules the tests enforce

- `engine/` imports only from `engine/`, plus types from `data/`. No DOM, Three.js, timers, clock or `Math.random`, and no class names.
- Every data file passes its schema, and every provisional value points to an entry in `DECISIONS.md`.
- Curves meet the hits-to-kill targets on every wave where the enemy appears.
- Class stats, ability unlocks, and enemy DEF and MND match the original at every level, except the Monk fix.

`npm run check` also fails if `docs/tables/` does not match the data.

## To change a number

Edit the data file, run `npm run fit` if it touches class stats, enemy DEF or targets, copy any new HP curve into `data/enemies.json`, then run `npm run tables` and `npm run check`. Commit the changed tables with it: they are the record of the effect.

## Not done

- No combat resolution, run layer, simulator or rendering.
- Support and Elite enemies have rules in `data/enemies.json`, but no named enemies and no place in the waves (P-15).
- Restore is not in the data. Supports will inflict poison and Slow, so the party needs a cure (G-08).
- Specials, Sylvan form abilities, Challenge, Guard and enemy ability effects are described in `CURRENT_GAME.md` and `SPEC.md`, but are not data yet.
- Item passives are named with amounts only. Nothing reads them.
- Healing, MP and Special numbers have not been checked against the new HP curves.
- There is no lint setup: `typescript-eslint` does not support TypeScript 7 yet. The engine guard is a test instead.
- `three` is not installed. Add it in phase 6.
- The working copy is on Rett's computer, in `/home/rett_h/Projects/SuperDungeon2/superdungeon-main/superdungeon-reborn`, as a git repository with no remote. No GitHub repository or Pages deployment yet.

## Next

1. Phase 2: state, commands and events; then turn order, the basic attack, statuses, the classes one at a time, and enemy actions. Put Specials and form abilities in data first.
2. Exit test: a scripted 90-wave run completes and replays identically from its seed.

Still needed from Rett: P-15 (placement and names), G-08 (Restore), the other provisional entries, and the open spec questions in `DECISIONS.md`.
