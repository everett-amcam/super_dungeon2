# Status

Last updated 2026-12-28. Phase 3, the simulator and balance pass, was merged into `main` on 2026-12-28 with Rett's approval. The simulator is built. The balance pass took the reference parties from 0-64% of runs clearing all waves to 25-89%, with Rett's own settings for Rage, Nirvana Fist and Chivalrous Code. One of the four is inside the target and the exit test is not met. Rett has paused balance changes until people have played. `docs/NUMBERS.md`, "Phase 3", has the results and what is left. Phase 2 is merged into `main`. Nothing is playable yet.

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
npm run sim        # 2,000 runs a party, rewrites docs/tables/simulation.md, about two minutes on 8 cores
npm run sim -- --runs 400 --set combat.bossBreathMaxHpShare=0.2    # try a value, writes nothing
npx tsx sim/usage.ts 50   # which actions the scripted player uses, by class and world
npm run survey     # the older phase 2 survey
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
| `data/run.json` | Consumables, the Tent and the level-up rule |
| `sim/policy.ts`, `camp.ts`, `run.ts` | The scripted player in battle and between waves, and a 90-wave run |
| `sim/report.ts`, `collect.ts`, `usage.ts` | The simulator (`npm run sim`), its tallies, and a check on what the scripted player does |
| `sim/survey.ts` | The phase 2 survey |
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
- 800 random battles keep every state legal and use every ability.

`npm run check` also fails if `docs/tables/` does not match the data, or if `simulation.md` was made from other data, engine or scripted-player code than is checked in. Rerun `npm run sim` after any such change.

## To change a number

Try it first with `npm run sim -- --runs 400 --set path=value`. Then edit the data file, run `npm run fit` if it touches class stats, enemy DEF or targets, copy any new HP curve into `data/enemies.json`, then run `npm run tables`, `npm run sim` and `npm run check`. Commit the changed tables with it: they are the record of the effect. A balance change can break the "completes" half of the exit test. Its comment says what to do.

## Not done

- The phase 3 exit test. See `docs/NUMBERS.md`, "Phase 3", and S-02 to S-05 in `DECISIONS.md`.
- The simulator has no gear. Recovery between waves is a stand-in in `sim/run.ts` using `data/run.json` and `recoverParty` in `engine/party.ts`. Phase 4 builds the real run layer and should reuse both.
- The scripted player uses a Special as soon as it is ready, never Guards, and never stalls to heal (S-04).
- Item passives are named with amounts only. Nothing reads them, and gear does not reach combat yet.
- Class change at the Tavern, rewards, stash and saves are phase 4.
- There is no lint setup: `typescript-eslint` does not support TypeScript 7 yet. The engine guard is a test instead.
- `three` is not installed. Add it in phase 6.
- The working copy is on Rett's computer, in `/home/rett_h/Projects/SuperDungeon2/superdungeon-main/superdungeon-reborn`, as a git repository with no remote. No GitHub repository or Pages deployment yet.

## Next

Rett paused balance changes on 2026-12-28: people find different and better strategies than the scripted player, so the next tuning waits for the playable 2D build. Phase 3's exit test stays unmet until then. Rett has also said Specials may be retuned freely when tuning resumes. Go on to phase 4, the run layer. P-20 to P-22, P-24, S-04 and S-05 in `DECISIONS.md` still need Rett's answers.
