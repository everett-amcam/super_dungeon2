# Decisions

`docs/SPEC.md` is the source of truth and changes only when Rett confirms something. This file records what is settled, what is provisional and what is open. Data files mark provisional values with the IDs below, and a test checks that every marker has an entry here.

When Rett confirms a provisional entry: move it to Confirmed with the date, update `docs/SPEC.md`, and remove its markers from the data files.

## Confirmed

From the spec (2026-12-25) and the session brief (2026-12-27). Only points that are easy to get wrong are repeated.

- The spec wins for the rebuild, `game.js` wins for how the current game behaves, and the README comes last.
- The Monk's MND growth is applied in the rebuild.
- Slow moves the target to the bottom of the turn order. Its exact place is below.
- Taunt is replaced by the Paladin's Challenge as the only way to redirect attacks.
- `ephaugh/superdungeon` stays live and is never pushed to.
- No logic branches on a class name, and every balance change ships with a run showing its effect.

Confirmed by Rett on 2026-12-27, after session 1:

- **Rage and the cap (was P-04).** Rage doubles the finished damage. Empower and Rage multiply together, capped at x4 per hit. Fury's second attack does not count toward the cap and does not get Rage. Challenge's double damage sits outside the cap.
- **Slow (was P-09).** Tier 5, below always-last. A slowed actor's actions all go there, except Specials, which stay first. Inside the tier, the normal order applies, then the speed roll. A slowed boss's breath therefore comes last but still happens.
- **Stat drops work on enemies (was G-01).** The simulator must count Frost and Hydro as real party buffs.
- **A Sylvan form lasts 3 actions, including the Shift turn (was G-10).**
- **Elite.** In Rett's words: "usually a Caster or Bruiser with 10% increased stats, access to a Bruiser Ability or Orison, and have two actions instead of 1."
- **Support.** In Rett's words: "either attacks or depending on the type of support it will cast a healing spell on an allied enemy, cast a poison spell against the player party, or a slow spell against the party."

Confirmed by Rett on 2026-12-27, by accepting three recommendations:

- **Elite Bruiser.** At most one heavy hit a round, and a normal attack with the other action.
- **Restore (was G-08, settled 2026-12-28).** In Rett's words: "Restore should dispel the oldest condition, Restore 2 dispels ALL of them." Both always work and target one ally, at the original costs and levels. Poison, Slow and stat drops all count as conditions, the same set that Shift clears. That last part is a reading of "condition", which Rett did not spell out.
- **Ember Kobold (2026-12-28).** The new name of the Badlands' ordinary Caster, "Elite Kobold" in the current game, because it is not an Elite.
- **Where Supports appear.** In every world a Support replaces one Weakling in waves 8, 11 and 13 (`BWS`, `WWWS`, `WSBC`).
- **Where Elites appear (changed 2026-12-28).** Waves 6 and 12 of every world, replacing the earlier wave 14. In Rett's words: "We can adjust wave balance and apportionment as needed to balance this." The line-ups are P-19.

Confirmed by Rett on 2026-12-28 ("Lock them in"):

- **Elite and Support names (was P-15).** The names below. The type of Support in each world was shown beside the names and is taken as confirmed with them.

| World | Elite Caster (from), wave 6 | Elite Bruiser (from), wave 12 | Support | Type |
| --- | --- | --- | --- | --- |
| Overworld | Kobold Pyromancer (Kobold) | Goblin Chief (Goblin) | Hedge Witch | Healer |
| Desert | Storm Pharaoh (Mummy) | Bandit King (Thief) | Scorpion Priest | Poisoner |
| Catacombs | Banshee Queen (Banshee) | Abyssal Ooze (Ooze) | Gravebinder | Slower |
| Jungle | Nessiedon Matriarch (Nessiedon) | Tyrant Megasaurus (Megasaurus) | Moss Druid | Healer |
| Badlands | Kobold Archmage (Ember Kobold) | Dracoguard Captain (Dracoguard) | Ash Viper | Poisoner |
| ??? | Elder Thing Oracle (Elder Thing) | Elder Shoggoth (Shoggoth) | Nightgaunt | Slower |

Confirmed by Rett on 2026-12-28, after the phase 3 report:

- **Chivalrous Code adds 50%, was 60%.** In Rett's words: "Reduce Chivalrous Code to 50% boost."
- **Specials may be retuned.** "Since the damage/HP calculations are being redone we can totally retune specials and tone them down." No Special has been changed on the strength of this yet, apart from Nirvana Fist (P-23).
- **No further balance changes for now.** "Hold off on further balancing changes, since I have found that human players identify and use very different strategies than AI and usually with greater success." The simulator's numbers are a floor set by a simple scripted player. The next tuning waits for people playing the 2D build (phase 5).

Confirmed by Rett on 2026-12-28, in the project chat:

- **The Paladin stays as it is for now**, with Chivalrous Code at 50% (was S-02).
- **The Shaman stays as it is.** "Shaman's reduced damage output is the tax of also being a support caster." (was S-03)
- **Nirvana Fist grants Fury and Lifelink.** "Nirvana fist should still grant fury and lifelink." The phase 3 change that removed them is undone.
- **Rage never costs HP.** "It merely makes the Barbarian TAKE more damage that round." That is what the engine does: Rage is a stance set when the command is chosen, it multiplies damage dealt and damage taken, and it ends with the round.
- **A raging Barbarian takes 1.5 times damage that round (was P-23).** "Let's settle at 1.5 times more damage." The current game has double, and the first phase 3 pass tried 1.25.

Confirmed by Rett on 2026-12-28, after the phase 4 report. In Rett's words: "Tents should NOT revive fallen party memebrs. Players should have a mechanism to exit the game and come back to where they left off. Normal waves should not always offer something like the scroll. A dead character should HURT, but having the chance to revive every 3ish waves via a scroll is good."

- **A Tent does not revive (was part of P-20).** It restores the living only. The simulator follows the same rule, and its scripted player no longer pitches a Tent just because someone is down.
- **Leave and come back (was part of P-28).** The game saves after every action, so a player returns to the same moment, in the middle of a fight included. Leaving is not the quit that forfeits a run: that stays a separate, deliberate action. Saving after every action is how the request was built. The older wave-start rule is still a setting, `autosave` in `data/run.json`.
- **A Scroll is not always offered.** Potion and Serum are offered after every normal wave, and a Scroll only sometimes. How often is P-29.

Confirmed by Rett on 2026-12-31, after playing the published build:

- **More HP for common enemies in worlds 4 to 6 (was P-31).** Every archetype but the boss has its HP multiplied by 1.25 in world 4, 1.5 in world 5 and 1.75 in world 6. Elites follow their base. It started from Rett's loss to the King in Yellow: "Not sure common enemies had enough health near the end. Old game assumed that the player had Empower X up on physical attacking characters." The numbers are `hpByWorld` in `data/enemies.json`, and the hits-to-kill targets for those worlds rose to match. Boss HP is unchanged. Effect: `docs/NUMBERS.md`, "Late common enemies".
- **Zen heals 17% of maximum HP, was 27%.** In Rett's words: "nerfing Zen to only a 17% self heal is a good idea. This should be included in the common enemy HP buff we have planned." Effect: `docs/NUMBERS.md`, "Zen at 17%".
- **Player Spells do 25% more damage.** In Rett's words: "I want all player Spell damage buffed by 25%. This should not touch Spellblade." It is `multiplier` 1.25 on the 13 damaging Spells in `data/abilities.json` (Fire, Frost, Shock and Hydro 1 to 3, and Omni), which scales finished damage, after MND is subtracted. The spell tier powers (P-05) are unchanged, because raising those would add more than 25% and would also move Meteor Storm, Elemental Fury and the Sylvan form moves. Our reading, not Rett's words: Specials and form moves that use the spell formula are not Spells and stay as they were. Enemy orisons are unchanged. Effect: `docs/NUMBERS.md`, "Spells at +25%".

Confirmed by Rett on 2027-01-01, by choosing "Publish both" after seeing the results:

- **One scale for the size of the numbers (was P-32).** In Rett's words: "let's scale the numbers up a bit across the board". All HP, damage and healing at a wave, on both sides, is multiplied by 1 + 0.0225 x (wave - 1): x1 at wave 1, x2 near wave 45, x3 at wave 90. It is `numberScale` in `data/combat.json`. STR, DEF, INT, MND and MP keep their numbers, and hits to kill and shares of maximum HP stay as they were. HP from gear grows too. Wounds keep their share as the scale grows between waves. A save from before the scale is converted when it loads, in the middle of a fight included. Effect: `docs/NUMBERS.md`, "Bigger numbers".
- **Longer late waves (was P-33).** In Rett's words: "have later waves last a bit longer". Common enemy HP in worlds 4, 5 and 6 is multiplied by 1.75, 2.75 and 4, replacing the 1.25, 1.5 and 1.75 above. Bruisers get 1.75, 2.5 and 3, so that none has more HP than the King in Yellow. Common enemies do 5%, 5% and 10% less damage in those worlds, because an extra round is also an extra round of hits. Bosses are unchanged. The numbers are `hpByWorld` and `damageByWorld` in `data/enemies.json`. Effect: `docs/NUMBERS.md`, "Longer late waves".

Confirmed by Rett on 2027-01-01, in the project chat:

- **The Adventurer, a tenth and final class.** All-around stats with weaker growth, twice the stat bonus from items, any item, and Skills that depend on what is worn and cost MP. Rett wrote Bonk!, Wound, Smash, Shield Slam, Steam Jet, Winter Wind, Thunderfury, Vampire and Cure.
- **One Skill per item.** "I like one skill per button." Thunderfury is the exception: a bonus for wearing a staff and a circlet together.
- **Smash and Vampire.** "Let's meet halfway on smash, and keep vampire as is." Halfway between x4 and x8 is read as the weapon's STR counted six times in all. Vampire is x1.25 with INT + STR, healing 100%.
- **The Special is Kitchen Sink**, and uses every equipped Skill at once.
- **Weapon families have their own Skills** ("I really like your suggestions!"). The dagger's Skill is not called Backstab, because that is the Thief's ability. Its new name is in P-34.

Confirmed by Rett on 2027-01-01, for every class:

- **Starting gear.** Shaman, Sorceress and Bishop start with a Simple Robe (+1 MND) and a Simple Rod, a two-handed staff (+1 INT). Everyone else starts with a Simple Tunic (+1 DEF) and a Simple Club or Simple Knife (+1 STR each). Gear from the stash goes on first: "Main Hand and Armor slots left empty get filled with the defaults I outlined." Effect: `docs/NUMBERS.md`, "Starting gear". Details are P-35.

Confirmed by Rett on 2027-01-02. They set the colors, the aspects and the four White tiers, and accepted five recommendations ("I like all of your suggestions"):

- **Item tiers.** White, Green, Blue, Purple and Orange, as in `docs/SPEC.md`. This replaces "no random affixes" and the common and rare items.
- **A Green's bonus grows with the wave it drops at.** The White item's own stats are fixed.
- **Passives work in battle.** Blue has one, Purple a stronger one or two, and Orange changes how a class plays.
- **The old items.** The 18 with passives are Blue, the best names of the rest are Purple, and the others are retired. A saved one turns into the closest new item.
- **Orange is limited**: about six, only in the last world, at most one offered a run. They can be stashed.
- **Maces give STR, and a separate line of scepters gives INT.** Both grant Bonk!.

Confirmed by Rett on 2027-01-02, for the Sylvan:

- **A Sylvan gives orders while shifted.** In Rett's words: "when they have shifted they can choose between Feral and Shift. Special should also be available, BUT it does not replace either option, it simply becomes an option at the top of the menu." Feral makes one random move of the current form, as in the old game. This replaces a form acting alone. Three details are readings of it: a Shift into another form starts a new count of 3 actions and acts at once, the form already worn cannot be picked again, and the same choices hold in Phoenix Form. Out of a form, a full gauge still turns Attack into the Special, as for everyone. Effect: `docs/NUMBERS.md`, "Feral and shifting between forms".

## Provisional

Proposed on 2026-12-27 and in use. Each needs a yes, or a different answer.

### P-01 Hits-to-kill targets
In `data/targets.json`. Party hits to kill: Weakling 1.5, Caster 1.75, Support 2.5, Bruiser 3.5 to 3.9 in worlds 1 to 3, rising in worlds 4 to 6 (see Confirmed), Boss 12 to 19. Enemy hits: see the table in `docs/tables/proposal.md`. Why: `docs/NUMBERS.md`.

### P-02 Player HP
Linear, `base + perLevel x level`. Per level: Barbarian 28, Monk and Paladin 26, Sylvan 21, Valkyrie and Ninja 19, Shaman 15, Sorceress and Bishop 14. The spec lists linear HP as an assumption to confirm.

### P-03 Enemy HP, STR and Caster INT
Straight-line curves per archetype replace the compounding HP and the archetype multipliers. Enemy STR is a bit more than twice the current value, because the spec's bruiser formula cannot reach its own targets otherwise. DEF and MND are unchanged.

### P-05 Spell tier multipliers
0.7, 0.8, 0.9 and Omni 1.2, replacing 1, 2, 3 and 5. With the old values one tier 3 spell would kill a whole normal wave.

### P-06 Paladin base stats
HP 28, STR 6, DEF 8, INT 4, MND 6. Growth is as the spec says.

### P-07 Equipment categories
In `data/proficiencies.json`. Head categories: circlet, hood, helm. "Two-handed" is a property of a weapon, not a category.

| Class | Weapons | Two-handed | Off hand | Armor | Head |
| --- | --- | --- | --- | --- | --- |
| Barbarian | Simple, martial | Yes | Second weapon | Light, medium | Hood, helm |
| Sorceress | Simple | Yes | Focus | Light | Circlet |
| Bishop | Simple | Yes | Focus, shield | Light, medium | Circlet |
| Valkyrie | Simple, martial | Yes | Shield | Medium, heavy | Circlet, helm |
| Ninja | Simple, martial | No | Second weapon | Light, medium | Hood |
| Shaman | Simple | Yes | Focus, shield | Light, medium | Circlet, hood |
| Monk | Simple | No | Second weapon | Light, medium | Hood |
| Sylvan | Simple | Yes | Focus | Light, medium | Circlet, hood |
| Paladin | Simple, martial | Yes | Shield | Medium, heavy | Helm |
| Adventurer | Simple, martial | Yes | Second weapon, shield, focus | Any | Any |

Of the first nine, only the Valkyrie and Paladin wear heavy armor, so plate stays tied to the two shield-bearers.

### P-08 Dual wield
Barbarian, Ninja, Monk and Adventurer. An off-hand weapon adds half its stats, rounded down, and never an extra attack. A second attack would double damage and stack with Fury. Half stats make two one-handed weapons about equal to one two-handed weapon.

### P-10 Item names, stats and effects
In `data/items.json`, listed in `docs/tables/items.md`. The tiers and what they mean are confirmed above. These are not:

- **The White names**, 17 lines of four, apart from Rett's four swords. Their waves are 1 to 22, 18 to 46, 42 to 70 and 66 to 100.
- **Budget.** An item's points scale with the middle of its waves and its slot, times 0.9 for White, 1.2 Blue, 1.4 Purple and 1.6 Orange. A passive no longer costs points.
- **The 22 Purples.** Rett asked for the best names among the 57 plain items. Which ones, and their effects, are Claude's picks.
- **The Oranges.** The World's End (Rage does not raise damage taken), The Thousand Hands (always Fury), The Black Star (Spells +50% against a lone enemy), The Last Wall (Guard draws every attack), The Undying Coat (survives one KO a wave) and The First Dawn (healing one ally heals the others for half). Names, effects and numbers are all drafts.

### P-11 Support and Elite details
What they do is confirmed above. These values are not:

- **Support stats:** the Support curves in `data/enemies.json`.
- **Support casting:** 50% chance to cast instead of attacking. The healer restores 25% of the target's maximum HP to the most wounded living ally. The poisoner and slower hit the whole party with the player's own Poison (70% each, 5 turns, 5% of maximum HP) and Slow (60% each, 5 turns), read from `data/abilities.json`.
- **Healer:** it heals another enemy, never itself, for 5 MP. With nobody else wounded when its turn comes, it attacks instead. The other two pay the spell's own MP cost, and a Support without the MP attacks.
- **Elite:** the 10% applies to maximum HP as well as STR, DEF, INT and MND. It does not apply to level or MP. The Elite uses its base's ability, and each action picks its own random target.
- **Elite Caster:** it may cast its orison with both actions. Rett limited only the Elite Bruiser. The setting is `elite.maxAbilityUses` in `data/enemies.json`.

### P-12 Zod for schemas
One definition gives both the runtime check and the TypeScript type, so the two cannot drift. It reports the exact path of a bad value and can express cross-field rules, such as "blue items have one passive". Valibot is smaller, but size is not a concern next to Three.js. Ajv would need separate type definitions.

### P-13 MP growth
Player MP is carried over exactly, compounding included, because the spec only changes HP. Enemy MP becomes linear. Caster MP reaches the 999 cap before level 60, so late spell costs barely matter. Recommended: make player MP linear in phase 3, once the simulator can show MP running out.

### P-14 Boss actions
Two in worlds 1 to 3, three in worlds 4 to 6, as the spec proposes.

### P-16 Empower starting values
x1.25, x1.5 and x2, from the spec, which lists them as proposals for the simulator. How Empower combines with Rage is confirmed above.

### P-17 Specials and Sylvan forms
In `data/abilities.json`. Hits, multipliers, chances and durations are carried over from the current game unchanged, except that Empower uses its new values. The spec says they will be retuned, which is phase 3 work. Chivalrous Code is confirmed at 50% (see Confirmed). Rett has said Specials may be retuned and toned down freely, since damage and HP are being redone.

### P-18 Rules the combat engine had to settle
Neither the spec nor the current game answers these. Each is built as described and is a small change to undo.

- **Slow takes hold at once.** If it lands on someone who has not acted yet, their action moves to the bottom in that same round.
- **Rounding.** All multipliers on a hit are multiplied together and rounded once, and a hit always does at least 1. The current game rounds after each multiplier, and can reach 0.
- **Stat drops with Auras.** A drop takes its share of the stat after Justice or Wisdom raises it.
- **Two Paladins on one enemy.** The newer Challenge replaces the older one.
- **Boss targeting (changed 2026-12-28, phase 3).** A boss breathes once a round and picks a target for each of its other attacks. The current game aims them all at one character, which KO'd a Sorceress or Bishop from full HP almost every round. The switch is `bossAttacksShareTarget` in `data/combat.json`. Effect: `docs/NUMBERS.md`, "Phase 3".
- **Poison and stances.** Protection, Guard, Rage and a form's damage modifier apply to poison, as Rage and forms do today.
- **Life and form drains.** Life heals from every hit a character lands, Specials and form attacks included, and not from poison.
- **Double KO.** If poison finishes both sides in the same round, it is a loss, as today.

### P-19 Line-ups for waves 6, 12 and 14
Wave 6 is an Elite Caster and a Weakling (`KW`, was `C`). Wave 12 is an Elite Bruiser and a Bruiser (`EB`, was `BBC`). Wave 14 goes back to its original `CBC`. `docs/NUMBERS.md` has the comparison. An Elite Caster alone lasted one round on average, no longer than a plain Caster. Three enemies in wave 12 with an Elite among them (`BEC`) raised damage taken by about half over `EB`.

### P-20 Recovery between waves
In `data/run.json`. The simulator follows the spec's reward table: after every wave that is neither a gear wave nor a boss, the party takes one consumable and it works at once. Potion 10% of maximum HP to the living, Serum 50% of maximum MP, Scroll revives at 33%, all from the current game. A Tent restores 50% HP and MP to the living as the spec says, and does not revive (confirmed 2026-12-28). One thing is still assumed: the party **starts with a Tent**. Gear is left out of the simulator altogether, so its results are a floor.

### P-21 Clear-rate targets and reference parties
In `data/targets.json`. Phase 1 set no target for how often a run should succeed. Proposed, with no gear and the scripted player: 25% to 50% of runs clear all 90 waves, and no world stops more than 15% of the parties that enter it. The four reference parties are the ones the phase 2 survey used. **The last world has its own floor (added 2026-12-28, answering S-01):** it may stop up to 35% of the parties that reach it, because the final boss is meant to be the hardest fight. The King in Yellow keeps three actions.

### P-22 A level-up adds the HP and MP it grants
`levelUp` in `data/run.json`. The current game raises maximum HP and MP on a level-up and leaves current HP and MP alone. With linear HP that costs a new party about a third of its health after wave 1 and a fifth after wave 4, before any enemy has hit it. Now a level-up adds the gain to current HP and MP as well, so the missing amount stays the same. It took the standard party's world 1 from 31% to 85%. Set both shares to 0 for the old rule.

### P-24 A round limit for Challenge on a boss: built, and left off
`challenge.bossRounds` and `challenge.bossRepeat` in `data/combat.json`. The spec says Challenge works on a boss for the whole fight, and that is still what happens: `bossRounds` is null. The limit was built to test S-02 and **did not do what was hoped**, so it is not switched on. 400 runs a party, share clearing all waves:

| Setting | Barb, Valk, Sorc, Bish | Pal, Barb, Sorc, Bish | Pal, Monk, Sham, Bish | Ninja, Sylv, Valk, Sham |
| --- | --- | --- | --- | --- |
| Whole fight (as the spec says) | 32% | 49% | 64% | 36% |
| 2 rounds, may be repeated | 32% | 38% | 63% | 36% |
| 2 rounds, once a boss | 32% | 30% | 60% | 36% |
| 3 rounds, once a boss | 32% | 43% | 67% | 36% |

It pulls down the Paladin party that was already inside the target and leaves the one that is too easy where it was. Bosses fall in about 3 rounds, so the Paladin's strength is not mainly Challenge on bosses. See S-02.

### P-25 Equipment rules the run layer had to settle
Built in `engine/gear.ts` and `engine/run.ts`. The spec gives the slots, and P-07 and P-08 give who can use what.

- **Stat bonuses reach combat.** A character's STR, DEF, INT, MND, maximum HP and maximum MP include what they wear. Passives do too: see P-37.
- **Changing gear never heals.** Current HP and MP stay as they are and are only capped by the new maximum. Otherwise taking armor off and on at a Tent would heal. At the start of a run and in the Tavern the party is fully rested, so it stays full.
- **Hands.** A two-handed weapon empties the off hand, and putting something in the off hand puts a two-handed weapon away. A dual wielder may carry a weapon in the off hand with the main hand empty.
- **Whatever comes off goes to the stash.** If the stash is full the action is refused until the player names something to discard.
- **Class change.** Gear the new class cannot use goes to the stash, and the character is fully restored, as in the current game.
- **The same item can be held more than once**, in the stash or on two characters.

### P-26 Reward rules the run layer had to settle
- **A boss gives two offers of three, one after the other.** The spec says "two gear picks". The other reading is two picks from one offer of three.
- **A gear offer rolls a tier for each item (P-36), then draws evenly from that tier's items in band.** It does not leave out items the current party cannot wear, since a class change or a later party might use them.
- **A normal wave offers Potion and Serum every time**, and a Scroll on some waves (P-29). The current game offers Potion and one of the other two.
- **The final boss still gives its two picks**, drawn from waves 74 to 100, for the stash.
- **A picked item may be thrown away at once**, which is how an offer is declined.
- **Offers have their own random rolls**, apart from the battle's, so what is offered never depends on how a fight went. Both are in the save.

### P-27 How a run ends
`endOfRun` in `data/run.json`. The spec covers a wipe and nothing else.

- **Winning.** The spec says the stash is the only thing that persists, so worn gear would vanish on a win. Built: after wave 90 the stash opens one last time (`victoryCamp`), and whatever is still worn when the run is finished is gone. It is not left as a drop.
- **Giving up a run counts as a wipe** at the wave the party is fighting or would fight next. Otherwise quitting before a hard boss would dodge the risk.
- **A wipe always replaces the old drop**, even when the new party wore nothing. That is the spec read literally: "the old drop is lost for good". The other reading is that a party with nothing on leaves the old drop where it was.
- **Recovery comes before the wave's reward**, after the level-up.

### P-28 Saves
`autosave` in `data/run.json`, and `save/`.

- **One save.** The stash, the fallen party's drop and the run are one JSON document, so they cannot disagree. The export file is the same text.
- **When.** After every action: confirmed, see above. This also closes a gap in the first rule, under which a player could close the page in a losing fight and retry the wave with other commands.
- **Reading a save checks it** against the game data, and a file that does not fit is refused with a reason. Nothing yet carries a save across a change to the data files: a run saved before a balance change continues with its old stats. The exception is a save from before the item tiers (version 1): its retired items become their successors in `retired`, in `data/items.json`, and the party's stats are worked out again.

### P-29 How often a Scroll is offered
`offerChance` on the Scroll in `data/run.json`: 0.33. After each normal wave a Scroll joins the offer with that chance, rolled with the offer rolls, so a reload cannot change it. Rett asked for "the chance to revive every 3ish waves". This reads it as one normal wave in three. A world has 10 normal waves, so that is 3 or 4 Scrolls a world on average. Being a chance, it can leave long gaps: any 8 normal waves in a row have a 4% chance of holding no Scroll. The other way is a fixed rhythm, such as every third normal wave, which never has a long gap but can be planned around. The simulator's before and after is in `docs/NUMBERS.md`, "Phase 4".

### P-30 What the 2D interface had to settle
In `client/`. None of it changes a rule or a number, and each is a small change to undo.

- **Leaving in the middle of giving orders.** The fight comes back at the same round, but orders already picked for that round are asked for again. The engine sees a round only once everyone has orders, so the save cannot hold half of one.
- **Enemy HP is a bar.** The current game shows it only as a number when the mouse rests on an enemy. Here a bar is always visible, and the number is in the tooltip and the Details window.
- **A run with an empty stash starts at once.** The preparation screen appears only when there is gear to put on.
- **Playing in two tabs.** The older tab stops and asks for a reload, so neither overwrites the other.
- **Battle speed** is normal, fast or instant, and a round can be skipped while it plays.
- **Class titles** come from the current game's help. The Paladin's, "The Protector", is new.
- **The Arena** is not in this build (still open below).

### P-34 The Adventurer's numbers and details
In `data/classes.json`, and `skills` and `gearSkills` in `data/abilities.json`. Effect: `docs/tables/adventurer.md`.

- **Stats.** 6 in everything and +1 a level, HP 20 + 18 a level, MP as the Valkyrie's but 5 higher at the start.
- **The name Exploit** for the dagger's Skill. It does x0.8, or x1.6 to a target with any condition.
- **MP costs**, from 4 for Bonk! to 60 for Thunderfury.
- **The Skills Claude proposed**, with all their numbers: Exploit, Shred, Skewer, Cleave, Flurry, Ambush, Headbutt, Second Wind and Brace.
- **Amounts Rett left open.** Bonk! and Headbutt lower stats by 20%, as tier 2 spells do. "Two rounds" is 2 turns as every other status counts them: the round it lands in and 2 more.
- **Bonk! attacks with STR or INT, whichever is higher**, because some maces give only INT.
- **A second weapon gives Flurry**, not its own family's Skill. Its bonus is halved as for everyone (P-08), then doubled.
- **Everything doubles**, maximum HP and MP from gear included.
- **Wound** bleeds for the same amount each time. A new Wound replaces the old bleed and keeps the larger amount.
- **Physical Skills work like other physical attacks** with Empower, Fury and Lifelink. Steam Jet, Winter Wind and Thunderfury work like Spells, with their 25%.
- **Winter Wind** hits every enemy and heals one chosen ally.
- **Kitchen Sink** asks for one enemy. Attacks go there, or to another enemy once it falls. Heals go to the most wounded ally. It costs no MP. With no gear at all there is nothing to use, so the plain Attack stays.
- **Starting gear** is now the same rule as for everyone: see P-35.

### P-35 Starter gear details
Who starts with what is confirmed above. `starting` in `data/classes.json`, `engine/gear.ts` and `engine/run.ts`. These points are not confirmed:

- **Club or Knife.** Every class that gets one can use both, so it was split by flavour: Ninja and Sylvan have the Knife, and Barbarian, Valkyrie, Monk, Paladin and Adventurer have the Club, which keeps Bonk! as the Adventurer's first Skill.
- **The Tunic is medium armor and the Robe light**, because those are the kinds every class that gets one can wear. So an Adventurer also starts with Second Wind.
- **A full off hand.** The Rod needs both hands. A caster who sets out with a shield or focus and no weapon gets a Simple Club, and keeps what the off hand holds.
- **Starter items vanish when taken off**, and are never stashed, dropped by a fallen party or offered. Otherwise every run would push up to eight of them into a 16-slot stash.
- **The Tavern does the same.** Leaving it with an empty Main Hand or Armor slot fills that slot, so a character who changed class is not left bare.

### P-36 Green bonuses and how often each tier drops
`greens` and `drops` in `data/items.json`.

- **Bonus.** 1 + 0.1 x the wave, in points, times the slot's share, split evenly between the aspect's stats. A stat rounds up. At wave 3 that makes Rett's example exactly: Shortsword +3 STR, Shortsword of Bears +4 STR and +5 HP.
- **Any aspect on any item.** A Quarterstaff of Strength can drop. Nothing is weighted towards the party.
- **Chances.** On gear waves White falls from 50% to 14% over the six worlds and Green stays near half. A boss never offers White. Orange is 2% an item on the last world's gear waves and 8% from the King in Yellow.
- **Bosses.** The tier follows the world just cleared, and the item comes from 10 waves ahead. So the boss of world 5 cannot offer Orange.
- **Ids.** A Green item is stored as `shortsword+bears@18`, so a save needs nothing but the id.

### P-37 How passives work
In `engine/effects.ts` and `engine/battle.ts`. The amounts are P-10.

- **They add up**, when two items have the same one, and count in full for a weapon in the off hand. The Adventurer's double bonus does not apply to them.
- **Damage bonuses** sit outside the x4 cap of Empower and Rage. "Physical" includes Spellblades. "Spell" is everything with the spell formula, Specials and form moves included.
- **Poison from gear** is 5% of maximum HP for 5 turns, the same as the Poison spell, and bosses are not immune to it, as they are not to the spell.
- **Healing** passives strengthen Heal Prayers, Winter Wind and Cure, not effects that restore a share of maximum HP.
- **Elemental** passives soften orisons of that element, not boss breath.
- **Immunity** covers Poison, Slow, bleeding and stat drops.
- **The Last Wall** comes after a Challenge, and does not draw orisons or breath.

## Open

### Raised by the simulator (phase 3)
Details in `docs/NUMBERS.md`, "Phase 3". Nothing has been changed for these.

| ID | Question | Recommendation |
| --- | --- | --- |
| S-04 | A party with a free heal (Rally, Zen) can stall on the last weak enemy and heal to full | Decide whether that is allowed. The scripted player does not do it |
| S-05 | Boss fights last about 3 rounds, against the 5 to 9 the hits-to-kill targets imply, because Specials arrive charged from earlier waves | Decide how long a boss fight should be. If longer: cut Specials or empty the gauges at a boss, and lower breath to match |

### Found in the current code
Details and evidence are in `docs/CURRENT_GAME.md`, section 12. "Default" is what phase 2 built, because nobody has answered yet.

| ID | Question | Default |
| --- | --- | --- |
| G-02 | Enemies whose target is already KO'd hit each other. Keep it? | No. They pick another living character |
| G-03 | Poison and Fury wins can give two levels. Keep it? | No. One level per wave, always |
| G-04 | Slow has no effect | Settled: see Confirmed |
| G-05 | A wipe freezes the game | Settled by the spec: game-over screen |
| G-06 | Monk MND growth | Settled by the spec: applied |
| G-07 | Monk Taunt and Dodge exist but cannot be obtained. Drop them? | Drop. Challenge replaces Taunt |
| G-08 | Restore is disabled, so nothing cures poison. Bring it back? | Settled: see Confirmed |
| G-09 | Orisons have unused strength values, 1.0 to 2.75. Should orisons differ? | No. All use 1.25 |
| G-11 | Should recasting the same Empower rank refresh it? | Yes |
| G-12 | Should buffs keep skipping a countdown on the round that wins a wave? | Yes, as today |
| G-13 | Battle Cry heals by the Valkyrie's maximum HP. Intended? | Keep |
| G-14 | Ninja and Shaman never learn Hydro 2. Oversight? | Keep as it is until confirmed |

### Still open from the spec
Whether the run stays at 15 waves per world. Boss action sets, and whether breath and Annihilate stay at 25%. Whether the party starts with a Tent (P-20 assumes yes). Whether KO'd characters miss the level-up (they do, as in the current game). Whether the Arena returns. The spec's "Assumptions to confirm" also stand, apart from those covered by P-02, P-14 and P-16.
