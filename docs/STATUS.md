# Status

Last updated 2026-12-28. Phase 4, the run layer, is built on the branch `phase-4-run-layer` and waits for Rett's review. Its exit test is met: headless tests cover a wipe, a recovery, an overwrite and a save reload. Rett's notes on it are in: Tents do not revive, a Scroll is offered after about one normal wave in three, and the game saves after every action so a player can leave and come back. Phases 2 and 3 are merged into `main`. Phase 3's exit test is not met, and Rett has paused balance changes until people have played (`docs/NUMBERS.md`, "Phase 3"). Nothing is playable yet. Phase 5, the 2D interface, is next.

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
| `data/run.json` | Consumables, the Tent, the level-up rule, the stash size, the end of a run and the autosave rule |
| `engine/run.ts` | The run layer: `startRun`, `act`. Rewards, stash, Tent, Tavern, class change, wipe, recovery, the end of a run |
| `engine/gear.ts` | Who can wear what, what worn gear adds, putting an item in a slot |
| `save/format.ts`, `save/store.ts` | The save file and its checks, autosave, load, export and import. Outside `engine/` because it uses Zod and storage |
| `sim/policy.ts`, `camp.ts`, `run.ts` | The scripted player in battle and between waves, and a 90-wave run |
| `sim/report.ts`, `collect.ts`, `usage.ts` | The simulator (`npm run sim`), its tallies, and a check on what the scripted player does |
| `sim/survey.ts` | The phase 2 survey |
| `sim/` (the rest) | Table generator, HP fitting, gear sums, recorded numbers from the original game |
| `tests/run/` | Gear, rewards, Tent, Tavern, and the phase 4 exit test. `helpers.ts` has a scripted player for the run layer |
| `tests/combat/` | Combat rules, every class, every enemy type, the exit test, random play |
| `tools/legacy/` | Runs the original `game.js` headless. Needs a path to it. It is not in this repository |
| `client/`, `assets/`, `tools/blender/` | Placeholders |

## How combat works

- A battle is a plain JSON state. `resolveRound(content, state, commands)` returns a new state and a list of events, and never changes the state it was given. The generator's position is part of the state, so a saved battle continues identically.
- Each character in `awaitingCommand(state)` needs one command. `choicesFor` lists what is legal. A character in a Sylvan form acts alone and is not in the list.
- An ability is a list of effects in `data/abilities.json`. To add one, combine existing effects. Only a new kind of effect needs code, in `effects.ts`.
- Events carry everything a screen needs. A test rebuilds the state from events alone and compares.

## How a run works

- A game is plain JSON: `{ stash, fallen, run }`. `act(content, game, action)` returns a new game and a list of events, and throws without changing anything if the action is not allowed now. Battle events pass straight through.
- `run.phase` says what the screen is: `start`, `battle`, `recovery`, `reward`, `camp`, `tavern`, `victory` or `over`. After a won battle come the level-up, the recovery screen if a fallen party's gear lies at that wave, each reward offer in turn, then a camp, or the Tavern after a boss.
- Actions: `next-wave`, `round` (the battle commands), `recover`, `take-reward`, `pitch-tent`, `equip`, `unequip`, `discard`, `change-class`, `finish` and `abandon`. Anything that could overflow the stash takes a `discard` list.
- `stashOpen(run)` and `classChangeOpen(run)` say what the screen may offer. `slotsFor` in `engine/gear.ts` says where a class can put an item.
- A character's stats in `run.party` already include gear. Combat reads them as before and knows nothing about items.
- Battle rolls and offer rolls are separate, and both are in the save. A run that leaves its gear in the stash plays exactly as the simulator does, and a test holds the two together.
- After every `act`, call `autosave(content, store, game)`. The rule in `data/run.json` is to save every time, so a player who leaves comes back to the same moment, mid-fight included. In the browser `store` is `localStorage`. Leaving needs no action. `abandon` is the deliberate quit that drops the gear.

## Rules the tests enforce

- `engine/` imports only from `engine/`, plus types from `data/`. No DOM, Three.js, timers, clock or `Math.random`, and no class names.
- Every data file passes its schema, and every provisional value points to an entry in `DECISIONS.md`.
- Curves meet the hits-to-kill targets on every wave where the enemy appears.
- Class stats, ability unlocks, and enemy DEF and MND match the original at every level, except the Monk fix.
- A 90-wave run completes and replays identically, from its seed and from recorded commands with a save and reload after every round.
- 800 random battles keep every state legal and use every ability.

- Every action leaves the game it was given untouched, and a save and reload in any phase changes nothing.
- A run through the run layer with its gear left in the stash gives the simulator's battles, event for event.
- A 90-wave run with gear, saved and reloaded after every action, replays identically.

`npm run check` also fails if `docs/tables/` does not match the data, or if `simulation.md` was made from other data, engine or scripted-player code than is checked in. Rerun `npm run sim` after any such change.

## To change a number

Try it first with `npm run sim -- --runs 400 --set path=value`. Then edit the data file, run `npm run fit` if it touches class stats, enemy DEF or targets, copy any new HP curve into `data/enemies.json`, then run `npm run tables`, `npm run sim` and `npm run check`. Commit the changed tables with it: they are the record of the effect. A balance change can break the "completes" half of the exit test. Its comment says what to do.

## Not done

- The phase 3 exit test. See `docs/NUMBERS.md`, "Phase 3", and S-04 and S-05 in `DECISIONS.md`.
- The simulator still has no gear and still uses its own loop in `sim/run.ts`. It follows the Tent and Scroll rules and rolls its offers exactly as the run layer does, but takes no gear. When tuning resumes, move it onto `engine/run.ts` with a player that wears gear. The scripted player in `tests/run/helpers.ts` is a start.
- The scripted player uses a Special as soon as it is ready, never Guards, and never stalls to heal (S-04).
- Item passives are named with amounts only. Nothing reads them. Stat bonuses do reach combat.
- Offers are not weighted by rarity or filtered by party (P-26).
- A save does not survive a change to the data files in the middle of a run (P-28).
- Help text and tooltips generated from data, which the spec asks for, belong with the interface in phase 5.
- There is no lint setup: `typescript-eslint` does not support TypeScript 7 yet. The engine guard is a test instead.
- `three` is not installed. Add it in phase 6.
- The working copy is on Rett's computer, in `/home/rett_h/Projects/SuperDungeon2/superdungeon-main/superdungeon-reborn`, as a git repository with no remote. No GitHub repository or Pages deployment yet.

## Next

Rett reviews phase 4 and merges `phase-4-run-layer`. Then phase 5: the playable 2D build on GitHub Pages, which needs a repository. It is the build people will play, and tuning waits for it.

Waiting for Rett's answers in `DECISIONS.md`: P-25 to P-29 from this phase, of which what a win does with worn gear (P-27) and how often a Scroll comes up (P-29) matter most. Also P-20 (the party starts with a Tent), P-07 and P-08 (who can wear what, dual wielding), P-21, P-22, P-24, S-04 and S-05.
