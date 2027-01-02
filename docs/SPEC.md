# Superdungeon rebuild: spec and roadmap

Dec 25, 2026 · @Mr. Rett

## Overview

The rebuild replaces the single-file vanilla JS game with a TypeScript game whose combat engine runs without graphics, so balance is simulated and tuned before any art exists. The current game stays live at [ephaugh.github.io/superdungeon](https://ephaugh.github.io/superdungeon/) until the rebuild is playable.

**What changes**

- Stat progression is derived from hits-to-kill targets, keeping the current four stats and formulas.
- A four-slot equipment system with five tiers of loot.
- A persistent 16-slot stash, with gear lost on a wipe and recoverable by a later party.
- Characters (Red, Blue, Green, Yellow) are separate from classes and keep their identity through class changes.
- Paladin joins as the ninth class, replacing the Knight design.
- 3D presentation in the style of the DS remake of Final Fantasy III.

**What stays**

- Turn-based combat with a party of four.
- Six worlds of 15 waves, each ending in a boss, with a Tavern after each boss.
- The eight existing classes, limit gauges and Specials, Rally, Lifelink, and priority tiers with a speed roll.
- No server: the game runs in the browser from a link.

## Stack and architecture

The game is TypeScript with Three.js, built with Vite and hosted on GitHub Pages.

| Layer | Choice | Reason |
| --- | --- | --- |
| Language | TypeScript, strict mode | Typed data for classes, items and enemies |
| Build | Vite | Fast dev server, static output |
| Rendering | Three.js | 3D in the browser with no install |
| Menus and HUD | HTML and CSS over the canvas | Simple to build and restyle |
| Tests | Vitest | Runs the engine without a browser |
| Hosting | GitHub Pages | Friends open a link, as now |
| Saves | Browser storage plus an export file | No server; saves move between devices by file |
| Assets | GLB files exported from Blender | Meshy produces the base models |

**Architecture rules**

- **Headless engine.** The combat and run logic is pure TypeScript with no DOM or Three.js imports. It takes a state and the player’s commands and returns a new state plus a list of events.
- **Seeded randomness.** Every random roll goes through one seeded generator. The same seed and the same commands always give the same result.
- **Data-driven content.** Classes, abilities, enemies, items, loot tables and wave tables are data files checked against a schema. No logic branches on a class name.
- **Presentation only presents.** The 3D layer plays the engine’s event list (damage, KO, aura on) as animation. It never computes an outcome.
- **Simulator.** A command-line tool plays thousands of seeded runs with scripted party policies and reports clear rate by wave, hits to kill, and damage as a share of HP.
- **Text from data.** Help text and tooltips are generated from the same numbers the engine uses.

## Run structure

A run is six worlds of 15 waves, 90 in total, and a full party wipe ends it. The wave count per world is provisional and stored as data so it can change.

- **Worlds:** Overworld, Desert, Catacombs, Jungle, Badlands, and “???”. Wave 15 of each is a boss: five dragons, then the King in Yellow.
- **Leveling:** every living character gains one level after each wave, on a retuned curve.
- **Reward:** after each wave the party picks one of three offers (see Equipment and loot).
- **Tavern:** after each boss. Full restore, limit gauges and Auras reset, any character may change class and keep their level, the stash is open, and the party receives a Tent.
- **Tent:** the party carries at most one. It can be deployed between any two waves. It restores 50% of each living character’s maximum HP and MP and opens the stash for gear changes. It does not revive KO’d characters and does not allow class changes.
- **Gear changes:** at run start, at a Tavern, or at a Tent. A newly picked item can also be equipped on the spot.
- **Saves:** the game autosaves after every action, including the random seed. A player can leave at any moment, in the middle of a fight included, and come back to exactly where they left off, so an outcome cannot be rerolled. Leaving is not giving up the run.
- **Game over:** a wipe shows a game-over screen with a restart button. The current game freezes here.

## Characters and classes

The party is always Red, Blue, Green and Yellow, and each wears one of ten classes. A character is a colour; a class is a model, a command set, stat growth and gear proficiencies. Two characters may wear the same class.

| Class | Commands and traits | Special |
| --- | --- | --- |
| Barbarian | Rage | Bloodfury |
| Sorceress | Area spells, Omni | Meteor Storm |
| Bishop | Heals, Empower, Revive, Miracle | Angelic Chorus |
| Valkyrie | Prayers, Rally | Battle Cry |
| Ninja | Spellblade | Night Slash |
| Shaman | Spells and Prayers | Elemental Fury |
| Monk | Arts: Rapid, Zen, Focus, Kick; no MP | Nirvana Fist |
| Sylvan | Shift into Bear, Unicorn or Cobra for 3 actions, including the Shift turn. In a form: Feral (a random move of the form) or Shift into another, with a ready Special as an extra option | Phoenix Form |
| Paladin | Challenge, Aura, Guard; no MP | Chivalrous Code |
| Adventurer | Skills, granted by the gear it wears | Kitchen Sink |

**Systems carried over, with numbers retuned**

- **Limit gauges and Specials.** The gauge fills from damage taken as a share of max HP, plus a small kill credit. At 100% the Attack command becomes the class Special. It resets on use, on KO and at the Tavern.
- **Rally.** A free party restore of HP and MP.
- **Restore.** A prayer that always works. Restore ends the oldest condition on one ally, and Restore 2 ends all of them. Conditions are poison, Slow and stat drops. Bishop, Valkyrie and Shaman learn both.
- **Lifelink.** Heals 50% of physical damage dealt. It does not apply to spell damage.
- **Priority tiers.** Tier 0 specials, 1 always-first, 2 boss breath, 3 normal, 4 always-last, 5 slowed, with a random speed roll inside a tier. Slow moves all of its target’s actions to tier 5, except Specials, which stay in tier 0.

**Fix carried into the rebuild:** the Monk’s MND growth is never applied in the current game. Growth comes from the class data file in the rebuild.

## Paladin

The Paladin is a tank and party buffer with four commands: Attack, Challenge, Aura and Guard. It has no MP.

**Stats:** HP and STR grow as the Monk’s. DEF, MND and INT grow as the Barbarian’s.

**Challenge**

- Costs the turn and resolves at always-first priority.
- The chosen enemy’s queued basic attacks and bruiser abilities retarget to the Paladin at once, and keep doing so.
- That enemy deals half damage to the Paladin and takes double damage from the Paladin’s Attack.
- Magic (orisons, breath, Annihilate) is neither drawn nor halved.
- One Challenge at a time. It ends when the target dies, the Paladin dies, or a new target is chosen. It works on bosses for the whole fight.

**Guard**

- Costs the turn and halves all damage the Paladin takes that round, magic included.
- It is set when the command is chosen, like Rage’s flag.

**Aura**

- Activating or switching an Aura costs the turn and resolves at always-first priority.
- The Aura then stays up for free while the Paladin is alive. Each Paladin runs one Aura at a time.
- An Aura ends when the Paladin is KO’d and must be recast after a revive. It carries between waves and resets at the Tavern.

| Level | Aura | Effect on the party |
| --- | --- | --- |
| 1 | Protection | All incoming damage reduced by 10% |
| 16 | Wisdom | 5% of max MP restored to each member at end of round; INT and MND +10% |
| 28 | Justice | STR +25% |
| 50 | Life | Heal 25% of damage dealt, physical and spell |

**Stacking rules**

- With several Paladins, different Auras stack and duplicates count once.
- Justice and Wisdom raise the stat itself, before the damage formula. They sit outside the cap on Empower, Fury and Rage.
- Life stacks with Lifelink: a character with both heals 75% of physical damage and 25% of spell damage.
- Protection, Guard and Challenge multiply together. A guarding Paladin under Protection takes 0.9 x 0.5 x 0.5 = 22.5% of a challenged enemy’s hit.
- The Paladin has no MP, so Wisdom’s MP restore only helps allies.

**Special: Chivalrous Code.** Adds 50% to every other living party member’s limit gauge, capped at 100.

**Presentation:** a marker and outline on the Challenged enemy, status text on the Paladin, and clear animations for Challenge, Guard and each Aura. Damage numbers are not tagged or altered.

The Aura percentages are starting values to adjust in playtesting.

## Adventurer

The Adventurer is an all-rounder whose role is its loadout. Confirmed by Rett on 2027-01-01. Every number not given here is provisional.

- **Stats:** all-around, with weaker growth than any other class.
- **Gear:** it can equip any item, and gets twice the stat bonus from each.
- **Skills:** one command list, paid for in MP. Each item worn grants one Skill, and a weapon's family decides which. Worn gear is the only source of Skills.
- **Smash** (axes) counts the weapon's own STR six times in all, the doubling included.
- **Vampire** (a one-handed weapon and a focus) hits for 1.25 times attack damage with INT and STR together, and heals for all of it.
- **Special: Kitchen Sink.** Uses every equipped Skill at once.

The full Skill list is in `data/abilities.json`.

## Stat math and combat

The four stats and the subtractive damage formulas stay; the numbers around them are rebuilt from hits-to-kill targets and checked in the simulator.

**Kept from the current game**

- Stats: STR, DEF, INT, MND. Each rises by 1 per level plus a class bonus.
- Physical damage: (level + STR) x multiplier - (level + DEF).
- Magic damage: the same shape using INT and MND.

**Method**

1. Set a hits-to-kill target for each world and archetype, in both directions: how many party hits an enemy should survive, and how many enemy hits a tank and a caster should survive.
2. Derive enemy HP and player HP from those targets and the damage formula.
3. Run the simulator and adjust until clear rates match the intended difficulty.

**Changes**

- **HP growth.** The current 5% compounding HP growth outruns linear damage, which makes plain hits lethal early and negligible late. Player and enemy HP grow roughly in line with damage in the rebuild.
- **Size of the numbers.** All HP, damage and healing, on both sides, grow together from x1 at wave 1 to x3 at wave 90. This changes how big the numbers are and not how many hits anything takes.
- **Late common enemies.** Enemies other than bosses have 1.75, 2.75 and 4 times the HP in worlds 4, 5 and 6 (Bruisers 1.75, 2.5 and 3), because attackers are expected to have Empower up by then and late waves should last longer. Their attacks do 5%, 5% and 10% less damage in those worlds.
- **Zen.** Heals 17% of the Monk’s maximum HP. The current game heals 27%.
- **Spells.** Every damaging player Spell does 1.25 times its finished damage. Spellblades do not get this.
- **Multiplier stack.** Empower, Fury and Rage are compressed and capped so enemy HP does not need to balloon to absorb them. The current values are Empower x1.5 / x3 / x5 and Rage x3.0. Starting values for the simulator: Empower x1.25 / x1.5 / x2, Rage x2, Fury unchanged at two attacks, combined cap x4. Rage doubles the finished damage, and the Barbarian takes 1.5 times damage for that round. It never costs HP. The cap applies to Empower times Rage on each hit. Fury’s second attack does not count toward the cap and does not get Rage. Challenge’s double damage sits outside the cap.
- **Stat drops.** Effects that lower a stat work on both sides, enemies included.
- **Stat buffs.** Buffs that raise a stat (Justice, Wisdom) apply before the formula and are outside the cap.
- **Damage reduction.** Reductions from different sources multiply together.

**Tuning bounds**

- All 90 waves are tuned for a party that starts with an empty stash.
- A party with Justice active is the upper bound for physical damage from wave 28 on.

## Enemies and bosses

Enemies come in five archetypes plus bosses, and the main late-game threat is a DEF-dependent heavy hit.

| Archetype | Role |
| --- | --- |
| Weakling | Basic attacker, low HP |
| Bruiser | High HP, single-target heavy hit |
| Caster | Area orison against the whole party |
| Support | Attacks, or casts by type: heals an ally, poisons the party or slows the party |
| Elite | A Caster or Bruiser with 10% increased stats and two actions per round |
| Boss | Wave 15 of each world, several actions per round |

- **Bruiser ability.** A heavy physical hit through the normal formula in which DEF counts double: (level + STR) x 3 - 2 x (level + DEF). The tuning target is about 25% of a Barbarian’s, Monk’s or Paladin’s HP and 60 to 70% of a caster’s. Challenge, Guard and Protection all reduce it. This replaces the current “20% of the bruiser’s own max HP” rule.
- **Elite.** Usually a Caster or Bruiser with 10% increased stats. It has access to a bruiser ability or an orison, and two actions instead of one. An Elite Bruiser uses its heavy hit at most once a round. Elites appear in waves 6 and 12 of each world.
- **Support.** It either attacks or casts, depending on its type: a healing spell on an allied enemy, a poison spell against the party, or a slow spell against the party. In each world a Support replaces one Weakling in waves 8, 11 and 13.
- **Names.** The Elites and Supports of each world:

| World | Elite Caster | Elite Bruiser | Support | Type |
| --- | --- | --- | --- | --- |
| Overworld | Kobold Pyromancer | Goblin Chief | Hedge Witch | Healer |
| Desert | Storm Pharaoh | Bandit King | Scorpion Priest | Poisoner |
| Catacombs | Banshee Queen | Abyssal Ooze | Gravebinder | Slower |
| Jungle | Nessiedon Matriarch | Tyrant Megasaurus | Moss Druid | Healer |
| Badlands | Kobold Archmage | Dracoguard Captain | Ash Viper | Poisoner |
| ??? | Elder Thing Oracle | Elder Shoggoth | Nightgaunt | Slower |

- **Targeting.** Each enemy picks a random living character before the round resolves. Challenge is the only way to redirect attacks.
- **Bosses.** Bosses get harder through more actions per round, not larger health pools. Starting proposal: two actions in worlds 1 to 3, three in worlds 4 to 6.
- **Final world.** The “???” world keeps its own enemies: Mi-go, Shoggoth and Elder.

## Equipment and loot

Each character has four slots (Main Hand, Off Hand, Armor, Head) filled with items, and class proficiencies decide who can use what.

**Slots and categories**

- **Main Hand:** simple or martial weapons. Two-handed weapons fill both hand slots.
- **Off Hand:** a shield, a second weapon, or a focus.
- **Armor:** light, medium or heavy.
- **Head:** categories to be defined.
- **Proficiency table:** each class lists the categories it may equip. A character can use an item whenever their current class is proficient. Items have no level requirement.

**Items**

- An item's tier is the color of its name, and each offer rolls the tier first.

| Color | Tier | What it is |
| --- | --- | --- |
| White | Basic | Plain stats and a plain name. Every line of items has four, from early game to late: Shortsword, Rapier, Longsword, Broadsword |
| Green | Enhanced | A White item with one random aspect, which adds to one or two stats: Shortsword of Bears adds HP and STR. Drops all game, and the bonus grows with the wave it drops at |
| Blue | Rare | A unique name and one special effect |
| Purple | Epic | A unique name and a stronger special effect, or two |
| Orange | Legendary | A handful of exceptional items that change how a class plays. Only in the last world, and a run offers at most one |

- The aspects are Strength, Defense, Intellect, Mind, Power (MP), Stamina (HP), Bears (HP, STR), Whales (INT, HP), Turtles (HP, DEF), Seals (HP, MND), Eels (HP, MP), Oxen (STR, DEF), Apes (STR, INT), Boars (STR, MND), Panthers (STR, MP), Stags (DEF, MND), Condors (DEF, INT), Lobsters (DEF, MP), Owls (INT, MP), Raptors (INT, MND) and Scarabs (MND, MP).
- Blue items and above are exceptional and specialized next to Green ones, and their effects work in battle.
- Maces give STR. Scepters are their INT counterpart, and both grant Bonk!.
- Main Hand and Off Hand items show on the 3D model. Armor and Head do not.

**Starting gear**

At the start of a run the party can put on gear from the stash. Main Hand and Armor slots still empty when it sets out are filled:

| Classes | Main Hand | Armor |
| --- | --- | --- |
| Sorceress, Bishop, Shaman | Simple Rod, a two-handed staff (+1 INT) | Simple Robe (+1 MND) |
| Everyone else | Simple Club or Simple Knife (+1 STR) | Simple Tunic (+1 DEF) |

**Rewards**

After every wave the party picks one of three offers.

| Wave | Offer |
| --- | --- |
| Normal waves | Potion and Serum, and on some waves a Scroll |
| Waves 3, 6, 9 and 12 of each world | Three gear items |
| Boss (wave 15) | Two gear picks |

- That is 6 gear picks per world and 36 per run, against 16 equipment slots.
- A picked item is equipped on the spot or sent to the stash. If the stash is full, something is discarded.
- Current consumables carry over as the starting set: Potion (HP to living allies), Serum (MP) and Scroll (revive all).
- A Scroll is not offered after every normal wave. A KO’d character should hurt, and the chance to revive comes up about once every three waves.

**Sliding loot table**

- Each item has a wave band, for example waves 10 to 30.
- A gear offer draws from items whose band includes the current wave.
- Boss picks draw from about 10 waves ahead.

## Stash and fallen-party recovery

A 16-slot stash persists between runs and is the only thing that does. It is also the party’s bag during a run.

- **Access:** at run start, at a Tavern, and at a Tent.
- **Risk:** items in the stash are always safe. Only equipped gear is at risk.
- **Wipe:** when the party wipes, everything equipped drops at that wave as the fallen party’s loot.
- **Recovery:** a later party that clears that wave normally gets a recovery screen and takes the dropped gear into the stash. If it does not all fit, the player chooses what to keep.
- **One fallen party at a time:** if a later party wipes before clearing that wave, the old drop is lost for good and the new party’s gear takes its place.
- **Storage:** the stash and run saves live in browser storage. An export file moves them between devices.

Because nothing gates stash gear by level, a stocked stash makes the early worlds faster. The cost is that wearing that gear puts it at risk.

## Art and presentation

The target look is the DS remake of Final Fantasy III: chibi, low-poly 3D characters in a fixed side-view battle. Models come from Meshy and are finished in Blender.

**Character tinting**

- Each class has one model. Its tint regions are painted pink in Blender.
- The export step turns the pink regions into a mask, and the game recolours the mask red, blue, green or yellow for the character wearing the class.
- This needs 10 class models, not 40.

**Model list**

| Group | Count | Notes |
| --- | --- | --- |
| Class models | 9 | One shared skeleton with hand attach points |
| Weapons, shields, foci | About 10 | One model per category, not per item |
| Sylvan forms | 4 | Bear, Unicorn, Cobra, Phoenix |
| Enemies | Up to 30 | Five archetypes across six worlds; recolours reduce this |
| Bosses | 6 | Five dragons and the King in Yellow |

**Pipeline**

1. Generate the base model in Meshy.
2. In Blender: clean up, fit to the shared skeleton, paint the tint regions, add the animations.
3. Export a GLB with the mask texture through a script.

The Meshy-to-Blender scripts from Darkest Night are the starting point for step 3.

**Animation and camera**

- Five animations per model: idle, attack, cast, hurt, KO.
- Fixed camera with the party on the right and enemies on the left.
- Camera cuts for Specials and boss actions.
- Particle effects for spells, a marker and outline for Challenge, and a visible indicator for the active Aura.

## Roadmap

The build runs in eight phases, with the game playable in 2D before any 3D work is required. Each phase has an exit test.

1. **Numbers and data.** Hits-to-kill targets, HP curves, multiplier values, the proficiency table and a first item list, all as data files. *Exit:* the data files are reviewed and pass schema checks.
2. **Headless engine.** Combat resolution, all nine classes, all enemy archetypes, limit gauges, Auras and Challenge, with unit tests. *Exit:* a scripted 90-wave run completes in tests and replays identically from its seed.
3. **Simulator and balance pass.** Thousands of runs per reference party from an empty stash. *Exit:* clear rates and damage-as-share-of-HP sit inside the targets from phase 1 in every world.
4. **Run layer.** Rewards, loot table, equipment, stash, Tent, Tavern, fallen-party recovery and saves. *Exit:* headless tests cover a wipe, a recovery, an overwrite and a save reload.
5. **Playable 2D build.** An HTML interface with placeholder art, published on GitHub Pages for friends to playtest. *Exit:* a full run is playable, the game-over screen works, and a save exports and imports.
6. **3D battle scene.** The Three.js scene, event-driven animation and camera cuts, using placeholder shapes and one test model. *Exit:* one class and one enemy play all five animations from engine events.
7. **Asset production.** The shared skeleton, tint mask and export script, then every class, weapon, enemy and boss model. *Exit:* no placeholder art remains.
8. **Content and tuning.** Item passives, boss action sets, Support and Elite abilities, and playtest-driven number changes. *Exit:* friends can finish a run.

Proving the asset pipeline on one model (the first half of phase 7) can start alongside phases 2 to 4, since it does not depend on the engine.

## Assumptions and open questions

These points were proposed during design but not explicitly confirmed, or not yet discussed.

**Assumptions to confirm**

- HP growth changes from 5% compounding to roughly linear, for players and enemies.
- Gear waves offer three gear items, and a picked item can be equipped immediately.
- Wiping on the fallen party’s own wave counts as failing to clear it, so the old drop is overwritten.
- Boss gear draws from about 10 waves ahead on the loot table.
- Consumables take effect when picked, as in the current game.
- The starting Empower values (x1.25 / x1.5 / x2) and boss action counts (two, then three) are proposals for the simulator.

**Open questions**

- [ ] What are the hits-to-kill targets for each world and archetype?
- [ ] Does the run stay at 15 waves per world?
- [ ] Which categories can each class equip, and what are the Head categories?
- [ ] Which classes can dual wield, and how does an off-hand weapon add damage?
- [ ] What are the named items and their passives?
- [ ] What actions does each boss have, and do Dragon Breath and Annihilate stay at 25% of max HP?
- [ ] Do KO’d characters still miss the level-up after a wave?
- [ ] Does the endless Arena return in the rebuild?

## Handoff

This document is the source of truth for the rebuild. Keep design discussion in a Claude project and do the build in Claude Code against a new repository.

**Claude project**

- Add this document, the original playtest handoff summary, and the current `game.js` as project knowledge.
- Use the project to settle the open questions and to draft the stat curves and item list.
- The earlier balance work is in the [Superdungeon scaling model](https://claude.ai/artifact/VqJvz2tZzRWYPi29xcTQXN).

**Repository**

- Check this document in as `docs/SPEC.md` and update it when a decision changes.
- Suggested layout: `engine/` (headless logic), `sim/` (simulator), `data/` (classes, enemies, items, waves), `client/` (Three.js and interface), `assets/` (GLB files), `tools/blender/` (export scripts), `docs/`.

**Working rules for the build**

- Once a design decision is made, implement it without re-raising concerns.
- The engine never imports rendering code.
- Numbers live in data files, never in logic.
- Every balance change ships with a simulator run showing its effect.

**First three tasks**

1. Propose the hits-to-kill table and the stat and HP curves that meet it.
2. Draft the proficiency table and the first item list.
3. Scaffold the repository with the engine, the seeded random generator and a first passing test.
