# Status

Last updated 2026-12-27. Phase 2, the combat engine, is built and passes its exit test, on the branch `phase-2-combat-engine`. Phase 1's numbers are drafted and still waiting for Rett's review. Nothing is playable yet.

## Start here

1. `docs/SPEC.md`: the design. Source of truth.
2. `docs/DECISIONS.md`: what is confirmed, provisional and open. Check whether Rett has answered anything since.
3. `docs/CURRENT_GAME.md`: how the original behaves. You should not need to read `game.js`.
4. `docs/NUMBERS.md` and `docs/tables/`: the balance proposal, and a first look at real runs.

## Run it

Needs Node 22.12 or newer.

```
npm install
npm run check      # types, tests, and generated tables up to date
npm run survey     # how far scripted parties get, about 20 seconds
npm run tables     # rewrite docs/tables after a data change
npm run fit        # print enemy HP curves that meet the targets
npm run dev        # placeholder page only
```

## What exists

| Path | Contents |
| --- | --- |
| `engine/battle.ts` | The way in: `startBattle`, `choicesFor`, `resolveRound`. Turn order, party and enemy turns, end of round |
| `engine/effects.ts` | What abilities do: damage, healing, statuses, stats, KO, limit gauge |
| `engine/enemies.ts` | Which enemies a wave has, and what each decides to do |
| `engine/party.ts` | Creating the party, levelling up, the Tavern's restore |
| `engine/types.ts` | The battle state, commands and events |
| `engine/rng.ts`, `stats.ts`, `damage.ts` | Seeded generator, stats at a level or wave, damage formulas |
| `data/*.json` | Classes, abilities, Specials, Sylvan forms, combat rules, enemies, waves, targets, proficiencies, 75 items |
| `data/schema.ts`, `data/index.ts` | Zod schemas, and the loader that checks every file |
| `sim/policy.ts`, `run.ts`, `survey.ts` | A scripted player, a 90-wave run, and a survey of many runs |
| `sim/` (the rest) | Table generator, HP fitting, gear sums, recorded numbers from the original game |
| `tests/combat/` | Combat rules, every class, every enemy type, the exit test, random play |
| `tools/legacy/` | Runs the original `game.js` headless. Needs a path to it. It is not in this repository |
| `client/`, `assets/`, `tools/blender/` | Placeholders |

## How combat works

- A battle is a plain JSON state. `resolveRound(content, state, commands)` returns a new state and a list of events, and never changes the state it was given. The generator's position is part of the state, so a saved battle continues identically.
- Each character in `awaitingCommand(state)` needs one command. `choicesFor` lists what is legal. A character in a Sylvan form acts alone and is not in the list.
- An ability is a list of effects in `data/abilities.json`. To add one, combine existing effects. Only a new kind of effect needs code, in `effects.ts`.
- Events carry everything a screen needs. A test rebuilds the state from events alone and compares.

## Rules the tests enforce

- `engine/` imports only from `engine/`, plus types from `data/`. No DOM, Three.js, timers, clock or `Math.random`, and no class names.
- Every data file passes its schema, and every provisional value points to an entry in `DECISIONS.md`.
- Curves meet the hits-to-kill targets on every wave where the enemy appears.
- Class stats, ability unlocks, and enemy DEF and MND match the original at every level, except the Monk fix.
- A 90-wave run completes and replays identically, from its seed and from recorded commands with a save and reload after every round.
- 400 random battles keep every state legal and use every ability.

`npm run check` also fails if `docs/tables/` does not match the data.

## To change a number

Edit the data file, run `npm run fit` if it touches class stats, enemy DEF or targets, copy any new HP curve into `data/enemies.json`, then run `npm run tables` and `npm run check`. Commit the changed tables with it: they are the record of the effect. A balance change can break the "completes" half of the exit test. Its comment says what to do.

## Not done

- The exit test restores the party between waves, because consumables, Tents and gear belong to the run layer. With wounds carried over and nothing to heal them, scripted parties usually die in the first world (`NUMBERS.md`).
- Support and Elite enemies work and are tested, but have no named enemies and no place in the waves (P-15). The tests use stand-ins.
- Restore is not in the data. Supports inflict poison and Slow, and only waiting, Shift, Phoenix Form and the Tavern remove them (G-08).
- Item passives are named with amounts only. Nothing reads them, and gear does not reach combat yet.
- Class change at the Tavern, rewards, stash, Tent and saves are phase 4.
- Specials, forms and healing keep the original numbers and have not been tuned (P-17).
- There is no lint setup: `typescript-eslint` does not support TypeScript 7 yet. The engine guard is a test instead.
- `three` is not installed. Add it in phase 6.
- The working copy is on Rett's computer, in `/home/rett_h/Projects/SuperDungeon2/superdungeon-main/superdungeon-reborn`, as a git repository with no remote. No GitHub repository or Pages deployment yet.

## Next

Phase 3, the simulator and balance pass. Decide first what recovery between waves to assume, because it decides the result more than any other number. Phase 4 can also start: it does not need phase 3.

Still needed from Rett: Elite ability uses (P-11), G-08 (Restore), P-15 (placement and names), the other provisional entries, and the open spec questions in `DECISIONS.md`.
