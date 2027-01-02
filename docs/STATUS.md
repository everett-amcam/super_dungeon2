# Status

**2027-01-02 (later):** A Sylvan in a form chooses Feral, another Shift or a ready Special (`docs/DECISIONS.md`, Confirmed). Everyone standing is now in `awaitingCommand`. Feral is an ability whose only effect is `form-move`.

**2027-01-02:** Items have five color tiers, and their passives work. Published to `main` with Rett's yes on 2027-01-02; Rett likes where the Adventurer lands with them, so leave it and Smash alone. The rules are in `docs/SPEC.md`, the open details are P-10, P-36 and P-37, the full list is `docs/tables/items.md`, and the effect is in `docs/NUMBERS.md`, "Item tiers and working passives". Look items up with `itemOf` in `engine/items.ts`, never in `content.items`: a Green item is only an id, such as `shortsword+bears@18`. Passives reach battle in `kit.passives`, and `worn` in `engine/effects.ts` adds them up. Saves are version 2, and version 1 is converted on loading.

**2027-01-01 (latest):** Every class has starting gear (`starting` in `data/classes.json`), on the same branch. The run layer puts it on in `outfit`, before a wave that follows a full rest, and the simulator's party wears it too. Details are P-35.

**2027-01-01 (later):** The Adventurer, the tenth class, is published to `main` (merged 2027-01-01). Its rules are in `docs/SPEC.md`, its open numbers are P-34, and its simulation is `docs/tables/adventurer.md` (`npx tsx sim/adventurer.ts`). Gear reaches battle as `kit` on a party member: the Skills it grants and the weapon's STR. To add a Skill, add it to `skills` and say what grants it in `gearSkills`, both in `data/abilities.json`.

**2027-01-01:** Published to `main` with Rett's yes, together with Spells at +25%: HP, damage and healing grow to x3 by wave 90, and common enemies in worlds 4 to 6 last longer (`docs/DECISIONS.md`, Confirmed). Formulas and curves in `engine/damage.ts` and `engine/stats.ts` stay unscaled. `numberScale` is applied where a combatant is made (`statsWith`, `createEnemies`) and where a formula's result becomes HP (`effects.ts`). A save records its scale and is converted on loading.

**2026-12-31 (later):** Rett raised all player Spell damage by 25%, Spellblade excluded (`docs/DECISIONS.md`, Confirmed).

**2026-12-31:** Rett confirmed more HP for common enemies in worlds 4 to 6 and Zen at 17% (`docs/DECISIONS.md`, Confirmed). `npx tsx sim/geared.ts 200` measures ordinary waves for a geared party that keeps Empower up.

Last updated 2026-12-28. Phase 5, the playable 2D build, was merged into `main` and published on 2026-12-28 with Rett's approval, for friends to playtest at https://everett-amcam.github.io/super_dungeon2/. A full run is playable, the game-over screen works, and a save exports and imports. Phases 1 to 4 are merged into `main`. Phase 3's exit test is not met, and Rett has paused balance changes until people have played (`docs/NUMBERS.md`, "Phase 3").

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
npm run dev        # play it at http://localhost:5173
npm run build      # the site, in dist/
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
| `data/*.json` | Classes, abilities, Specials, Sylvan forms, combat rules, enemies, waves, targets, proficiencies, items and their tiers |
| `data/schema.ts`, `data/index.ts` | Zod schemas, and the loader that checks every file |
| `data/run.json` | Consumables, the Tent, the level-up rule, the stash size, the end of a run and the autosave rule |
| `engine/run.ts` | The run layer: `startRun`, `act`. Rewards, stash, Tent, Tavern, class change, wipe, recovery, the end of a run |
| `engine/gear.ts` | Who can wear what, what worn gear adds, putting an item in a slot |
| `save/format.ts`, `save/store.ts` | The save file and its checks, autosave, load, export and import. Outside `engine/` because it uses Zod and storage |
| `sim/policy.ts`, `camp.ts`, `run.ts` | The scripted player in battle and between waves, and a 90-wave run |
| `sim/report.ts`, `collect.ts`, `usage.ts` | The simulator (`npm run sim`), its tallies, and a check on what the scripted player does |
| `sim/geared-run.ts`, `geared.ts`, `adventurer.ts` | A run that wears gear, its summary by world, and every class compared in the same seat |
| `sim/survey.ts` | The phase 2 survey |
| `sim/` (the rest) | Table generator, HP fitting, gear sums, recorded numbers from the original game |
| `tests/run/` | Gear, rewards, Tent, Tavern, and the phase 4 exit test. `helpers.ts` has a scripted player for the run layer |
| `tests/combat/` | Combat rules, every class, every enemy type, the exit test, random play |
| `tools/legacy/` | Runs the original `game.js` headless. Needs a path to it. It is not in this repository |
| `client/app.ts` | The page: which screen is up, `perform` (act, save, show), title, menu, leaving, import and export |
| `client/battle.ts`, `playback.ts` | Choosing commands, and playing the engine's events back one at a time |
| `client/between.ts`, `select.ts`, `help.ts` | Rewards, camp, Tavern, gear, recovery, victory and game over. Choosing classes. The guide |
| `client/text.ts` | Every sentence with a number in it, built from the data |
| `client/art.ts`, `art.json` | Placeholder drawings, and which one each class, form, enemy and world uses |
| `tests/client/` | The phase 5 exit test: a 90-wave run played by pressing the page's buttons. Also text, art and playback |
| `.github/workflows/pages.yml` | Checks every push, and publishes `main` on GitHub Pages |
| `assets/`, `tools/blender/` | Placeholders |

## How combat works

- A battle is a plain JSON state. `resolveRound(content, state, commands)` returns a new state and a list of events, and never changes the state it was given. The generator's position is part of the state, so a saved battle continues identically.
- Each character in `awaitingCommand(state)` needs one command. `choicesFor` lists what is legal. A character in a Sylvan form is in the list too, and may choose Feral, another form or a ready Special.
- An ability is a list of effects in `data/abilities.json`. To add one, combine existing effects. Only a new kind of effect needs code, in `effects.ts`.
- Events carry everything a screen needs. A test rebuilds the state from events alone and compares.

## How a run works

- A game is plain JSON: `{ stash, fallen, run }`. `act(content, game, action)` returns a new game and a list of events, and throws without changing anything if the action is not allowed now. Battle events pass straight through.
- `run.phase` says what the screen is: `start`, `battle`, `recovery`, `reward`, `camp`, `tavern`, `victory` or `over`. After a won battle come the level-up, the recovery screen if a fallen party's gear lies at that wave, each reward offer in turn, then a camp, or the Tavern after a boss.
- Actions: `next-wave`, `round` (the battle commands), `recover`, `take-reward`, `pitch-tent`, `equip`, `unequip`, `discard`, `change-class`, `finish` and `abandon`. Anything that could overflow the stash takes a `discard` list.
- `stashOpen(run)` and `classChangeOpen(run)` say what the screen may offer. `slotsFor` in `engine/gear.ts` says where a class can put an item.
- A character's stats in `run.party` already include gear. Combat reads them as before. All it knows about items is `kit`, for a class whose gear grants Skills.
- Battle rolls and offer rolls are separate, and both are in the save. A run that leaves its gear in the stash plays exactly as the simulator does, and a test holds the two together.
- After every `act`, call `autosave(content, store, game)`. The rule in `data/run.json` is to save every time, so a player who leaves comes back to the same moment, mid-fight included. In the browser `store` is `localStorage`. Leaving needs no action. `abandon` is the deliberate quit that drops the gear.

## How the interface works

- `App.perform(action)` is the only way the game changes: it calls `act`, saves, and draws the phase it finds. During a round the battle screen first plays the events, starting from the state before the round, then takes over the engine's state.
- The interface computes no outcome. Previews of gear and consumables come from `App.preview`, which runs the same `act` on a copy with a bottomless stash. That is also how it learns that a stash would overflow.
- Because the save is written before the playback starts, leaving in the middle of an animation loses nothing.
- Buttons carry `data-` attributes (`data-ability`, `data-target`, `data-equip` and so on) that `tests/client/player.ts` presses.
- A new class, enemy or world needs an entry in `client/art.json`. A new kind of effect or passive needs a sentence in `client/text.ts`.

## Publishing

The repository is `everett-amcam/super_dungeon2`: public, set as the remote `origin`, with Pages already set to deploy from GitHub Actions. Its first commit, the GPL-3.0 license, is merged in here. The workflow publishes every push to `main` at https://everett-amcam.github.io/super_dungeon2/. Never use `ephaugh/superdungeon`.

Saves belong to the address the game is played at, so one made at localhost moves to the published site by export and import.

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
- The simulator wears starter items only and still uses its own loop in `sim/run.ts`. It follows the Tent and Scroll rules and rolls its offers exactly as the run layer does, but takes no gear. When tuning resumes, move it onto `engine/run.ts` with a player that wears gear. The scripted player in `tests/run/helpers.ts` is a start.
- The scripted player uses a Special as soon as it is ready, never Guards, and never stalls to heal (S-04).
- Offers are not filtered by what the party can wear (P-26).
- A save does not survive a change to the data files in the middle of a run (P-28).
- There is no lint setup: `typescript-eslint` does not support TypeScript 7 yet. The engine guard is a test instead.
- `three` is not installed. Add it in phase 6.
- The working copy is on Rett's computer, in the `superdungeon-reborn` folder beside the current game.

## Next

Playtesting of the 2D build. Tuning waits for it. Phase 6 is the 3D battle scene.

Waiting for Rett's answers in `DECISIONS.md`: P-25 to P-30, of which what a win does with worn gear (P-27) and how often a Scroll comes up (P-29) matter most. Also P-20 (the party starts with a Tent), P-07 and P-08 (who can wear what, dual wielding), P-21, P-22, P-24, S-04 and S-05.
