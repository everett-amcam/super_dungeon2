# How the current game works

A mechanics reference for the original Superdungeon, read from `game.js` (3,560 lines, sha256 `6e4d4b5d…6a0ec8`). It describes what the code does, bugs included. It is not a design for the rebuild: `docs/SPEC.md` is. Function names are given so any line can be checked against the original.

Generated numbers: HP, hits to kill and damage shares at waves 1 to 90 are in [`tables/legacy.md`](tables/legacy.md). Every stat at every level is in `sim/legacy/legacy-data.json`, recorded by running the original code.

Claims marked **[run]** were confirmed by executing the original `game.js` with `node tools/legacy/check-claims.mjs path/to/game.js`.

## Contents

1. Characters and growth
2. Class data and unlocks
3. Enemies and waves
4. A round, step by step
5. Damage and healing formulas
6. Commands and abilities
7. Specials
8. Sylvan forms
9. Status effects
10. Limit gauge
11. Between waves
12. Dead, broken or ambiguous
13. README and in-game help that disagree with the code

## 1. Characters and growth

`Character`, `applyLevelUpGrowth(level)`, `recalculateStats`, `levelUp`

- A character starts at level 1 with its base stats **plus one level of growth** (`finalizePartySelection`).
- Every living character gains a level after each wave (`handleWinWave`). KO'd characters do not.
- A level-up raises maximum HP and MP but not current HP and MP.
- All four stats gain +1 per level, plus a class bonus:

| Class | Bonus on every level | Odd levels | Even levels |
| --- | --- | --- | --- |
| Barbarian, Monk | STR +1, DEF +1 | | |
| Sorceress, Bishop | INT +2, MND +1 | | |
| Shaman | INT +1 | DEF +1 | MND +1 |
| Valkyrie, Ninja, Sylvan | | DEF +1, MND +1 | STR +1, INT +1 |

- **Maximum HP.** From level 2: `round(maxHp x 1.05)`. Then on every level `ceil(result + class HP growth)`, capped at 9999. The product is rounded to the nearest whole number before the flat amount is added. The final round-up only matters for Sylvan, whose growth is 4.5.
- **Maximum MP** compounds the same way for classes with base MP above 0: `round(maxMp x 1.05)`, then the class amount, capped at 999. A Sorceress reaches the cap before level 60.
- The `growth` table in `CLASS_DATA` is read for HP and MP by every class, but for stats only where the branch for that class uses it. The Monk's `mnd: 1` is never read. Sylvan's `mnd: 0.3` is never read, and the code gives 0.5 on average.
- Class change (Tavern only) keeps the level, rebuilds stats and powers from level 1, and restores fully (`recalculateStats`).

## 2. Class data and unlocks

`CLASS_DATA`, `UNLOCK_SCHEDULE`, `POWER_DATA`

| Class | HP | MP | STR | DEF | INT | MND | HP growth | MP growth | Commands |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Barbarian | 30 | 0 | 7 | 7 | 5 | 4 | 6 | 0 | Attack, Rage |
| Sorceress | 15 | 20 | 5 | 5 | 6 | 7 | 2 | 3 | Attack, Spell |
| Bishop | 15 | 20 | 5 | 5 | 7 | 6 | 2 | 5 | Attack, Prayer |
| Valkyrie | 20 | 10 | 6 | 6 | 6 | 6 | 4 | 1 | Attack, Prayer, Rally |
| Ninja | 20 | 10 | 6 | 6 | 6 | 6 | 4 | 1 | Attack, Spell, Spellblade |
| Shaman | 17 | 15 | 5 | 5 | 6 | 6 | 3 | 2 | Attack, Spell, Prayer |
| Monk | 25 | 0 | 6 | 7 | 5 | 7 | 5 | 0 | Attack, Arts |
| Sylvan | 23 | 0 | 6 | 6 | 6 | 5 | 4.5 | 0 | Attack, Shift |

| Class | Learns (level: powers) |
| --- | --- |
| Barbarian | none |
| Sorceress | 1: Fire1, Frost1, Shock1, Hydro1, Poison. 10: Fire2. 18: Frost2, Hydro2. 24: Shock2. 30: Slow. 40: Fire3. 50: Frost3, Hydro3, Shock3. 65: Omni |
| Bishop | 1: Heal1, Empower1. 10: Heal2. 18: Empower2. 25: Revive. 28: Fury. 40: Heal3. 42: Lifelink. 50: Empower3. 65: Miracle |
| Valkyrie | 1: Heal1, Rally. 16: Empower1. 25: Heal2. 32: Empower2. 35: Fury. 39: Revive. 46: Lifelink. 60: Empower3. 65: Heal3 |
| Ninja | 1: Shock1. 10: FireBlade. 16: Fire1, Frost1, Hydro1, Poison. 20: FrostBlade. 25: Fire2. 30: ShockBlade. 32: Frost2. 38: Shock2. 40: HydroBlade. 44: Slow. 46: Fire3. 60: Frost3, Hydro3, Shock3 |
| Shaman | 1: Heal1, Shock1. 16: Fire1, Frost1, Hydro1, Poison, Empower1. 25: Heal2, Fire2. 33: Empower2, Frost2. 35: Fury. 39: Shock2. 40: Revive. 45: Slow. 46: Lifelink, Fire3. 60: Empower3, Frost3, Hydro3, Shock3 |
| Monk | 1: Rapid. 10: Zen. 20: Focus. 30: Kick |
| Sylvan | 1: Bear. 10: Unicorn. 25: Cobra |

The Ninja and the Shaman never learn Hydro2, though they learn the other three tier 2 spells and Hydro3 (G-14).

## 3. Enemies and waves

`calculateEnemyStats(wave)`, `generateEnemiesForWave(wave)`, `ENEMY_ARCHETYPES`, `DUNGEON_ENEMIES`, `WAVE_COMPOSITIONS`

Base stats before the archetype multiplier:

- HP starts at 15. Going from wave `n` to `n+1` multiplies it by a rate and rounds. The rate depends on `floor(n / 15)`: 1.083, 1.083, 1.083, 1.089, 1.035, 1.082 for worlds 1 to 6.
- MP starts at 10 and grows 12% per wave.
- STR, DEF, INT and MND are each `4 + (wave - 1) + 5 x worlds completed`.
- Enemy level equals the wave number.

| Archetype | HP | STR | DEF | INT | MND |
| --- | --- | --- | --- | --- | --- |
| Weakling | 1.05 | 1.1 | 0.9 | 1.0 | 1.0 |
| Bruiser | 1.80 | 1.2 | 1.1 | 1.0 | 0.6 |
| Caster | 1.0 | 1.0 | 0.8 | 1.3 | 1.3 |
| Boss | **4.275** | 2.0 | 1.5 | 1.3 | 1.3 |

Each result is rounded. The boss HP multiplier is written directly in `generateEnemiesForWave`. The 1.05 in the archetype table is never used for bosses.

| World | Weakling | Bruiser (ability, chance) | Caster (orison, chance) | Boss |
| --- | --- | --- | --- | --- |
| Overworld | Rat | Goblin (GoblinPunch, 50%) | Kobold (Pyro, fire, 41%) | White Dragon |
| Desert | Sand Worm | Thief (Backstab, 50%) | Mummy (Lightning, shock, 50%) | Blue Dragon |
| Catacombs | Skeleton | Ooze (AcidSplash, 50%) | Banshee (Freeze, frost, 70%) | Black Dragon |
| Jungle | Raptor | Megasaurus (Stomp, 50%) | Nessiedon (Wave, hydro, 70%) | Green Dragon |
| Badlands | Doomhound | Dracoguard (Slash, 75%) | Elite Kobold (Pyro+, fire, 70%) | Red Dragon |
| ??? | Mi-go | Shoggoth (Crush, 100%) | Elder Thing (Corruption, darkness, 75%) | King in Yellow |

Waves 1 to 14 of every world, in order: `W`, `WW`, `B`, `WB`, `BB`, `C`, `CW`, `BWW`, `CBW`, `CC`, `WWWW`, `BBC`, `WWBC`, `CBC`. Wave 15 is the boss alone.

**Arena (waves 91 and up).** Optional after the victory screen. The same compositions draw random enemies from all worlds and a random dragon as boss. HP grows 1% per wave, STR and INT +2, DEF and MND +0, but the +5 per 15 waves still applies to all four.

## 4. A round, step by step

1. **Commands.** Each living character picks a command in party order (`prepareCommandPhase`). Choosing Rage sets the Rage flag at once, so the Barbarian takes double damage for the whole round, before and after acting. Backing out clears it.
2. **Enemy actions are queued** (`queueEnemyActions`). Each enemy picks one random living character, now, before anything resolves. All of a boss's attacks go to that same character.
   - Dragon: Dragon Breath and one attack.
   - King in Yellow: Annihilate and two attacks.
   - Bruiser: ability by chance, otherwise attack.
   - Caster: orison by chance if it has 5 MP, otherwise attack.
3. **Sorting** (`startActionResolution`). Every action gets a whole-number speed roll from 0 to 99. Order is tier, then higher roll, then enemies before party on a tie.

| Tier | Actions |
| --- | --- |
| 0 | Specials |
| 1 | Rapid, and Cobra's uncontrolled turns |
| 2 | Dragon Breath, Annihilate |
| 3 | Everything else, including Shift |
| 4 | Focus |

4. **Resolution** (`executeNextQueuedAction`). A dead actor's action is skipped. MP is paid now, not when choosing, and the action is lost if MP has run out.
   - Single-target attack on a dead target: moves to a random living **enemy** (see section 12).
   - Prayer on a dead target: moves to a random living ally other than the caster, or the caster if alone.
   - Revive on someone already alive: fails, and the MP is spent.
5. **End of round** (`endRound`, `processEndOfRound`), only if both sides still stand, in this order:
   1. Party, member by member: count down each status, remove expired ones, take poison damage, end Rage.
   2. Enemies, one by one: count down, remove, take poison damage.
   3. A living Phoenix revives every other KO'd ally at 1 HP.
   4. Check for a loss, then a win.

Winning a wave skips step 5, so statuses do not count down on the winning round and they carry into the next wave.

## 5. Damage and healing formulas

`roll` is uniform from 1.5 to 1.95. Every formula rounds to a whole number and has a floor of 1. L is level.

| Formula | Function |
| --- | --- |
| Attack = (L + STR) x roll - (L + DEF) | `calculatePhysicalDamage` |
| Rage = the same with roll fixed at 3.0 | `calculatePhysicalDamage` |
| Spell = (L + INT) x tier x roll - (L + MND). Tiers are 1, 2, 3, and 5 for Omni | `calculateMagicDamage` |
| Orison = (L + INT) x 1.25 x roll - (L + MND) | `calculateOrisonDamage` |
| Spellblade = (L + STR + INT) x roll - (L + (DEF + MND) / 2) | `calculateSpellbladeDamage` |
| Bruiser ability = Attack + 20% of the bruiser's own maximum HP | `performBruiserAbility` |
| Dragon Breath, Annihilate = 25% of each target's maximum HP | `performDragonBreath` |
| Heal1 = 1.2 x (L + INT) x (1.0 to 1.15) + L | `calculateHeal1Amount` |
| Heal2 = 40 + 0.95 x (L + INT) + 3.75 x L | `calculateHealing` |
| Heal3 = 100 + 1.5 x (L + INT) + 6 x L | `calculateHealing` |

Other multipliers apply to the finished result, after subtraction and after the floor, rounding each time. That is why Rapid's x0.45 can turn 1 damage into 0 **[run]**.

**Damage the party takes** goes through `Character.takeDamage`: x2 while raging, and the Sylvan form's modifier. This covers poison and Dragon Breath too, so a raging Barbarian loses 50% of maximum HP to a breath **[run]**.

**Empower** multiplies Attack, Rage, Arts, Spellblade, every damaging Special (magic ones included) and all form attacks. It does not affect ordinary spells.

## 6. Commands and abilities

- **Rage:** one attack with the fixed 3.0 roll.
- **Spells** hit all enemies. Cost by tier: 5, 15, 30, and Omni 100. Elemental spells also lower a stat.
- **Poison** 5 MP, 70% chance per target. **Slow** 15 MP, 60% per target.
- **Prayers** target one ally: Heal 5, 15, 30. Empower 5, 15, 30 (x1.5, x3, x5). Revive 15 (25% HP). Fury 20. Lifelink 20 (heals 50% of physical damage dealt). Miracle 150 (full heal or revive, plus Empower3, Fury and Lifelink).
- **Rally** (Valkyrie, free): each living member gets `floor(10%)` of maximum HP, and 10% of maximum MP with a minimum of 5 and a maximum of 75.
- **Rapid:** 2 hits on random enemies at x0.45, or 4 hits with Fury. **Focus:** x1.8. **Kick:** x1.0 to all, no Fury bonus. **Zen:** heals 27% of maximum HP. All Arts are free.
- **Spellblades** (Ninja, 20 MP): one target, and lower a stat as a tier 2 spell does.
- **Fury** adds a second hit to Attack, Rage, Focus, Spellblade and single-target form attacks, if the target survived. The second hit of a Rage uses a normal roll.

## 7. Specials

Tier 0 and free. All Empower multipliers below are the current ones.

| Class | Special | Effect |
| --- | --- | --- |
| Barbarian | Bloodfury | 11 hits on random enemies at x0.8. Heals for all damage dealt, plus 50% more with Lifelink |
| Sorceress | Meteor Storm | 7 random hits of tier 3 magic at x2.5. Each lowers all four stats |
| Bishop | Angelic Chorus | Everyone to full HP and MP, reviving the KO'd |
| Valkyrie | Battle Cry | Living members gain Empower3 and Fury, and heal up to the **Valkyrie's** maximum HP |
| Ninja | Night Slash | Attack at x7 on every enemy, and certain poison |
| Shaman | Elemental Fury | Tier 3 Hydro (x1.5), Fire, Frost, Shock on all enemies, each lowering its stat |
| Monk | Nirvana Fist | Full self-heal, Empower3, Fury and Lifelink, then one random hit at x3 (x15 with its own Empower3) |
| Sylvan | Phoenix Form | Full self-heal, then 3 Phoenix actions |

## 8. Sylvan forms

`FORM_DATA`, `executeShift`, `executeFeral`, `executeFeralAbility`

Shift clears poison, slow and stat drops, then **acts at once** in the new form. The form lasts 3 actions including that one, so the player loses control for 2 further turns **[run]**. Being KO'd ends the form. A form carries over into the next wave.

| Form | Passive | Abilities (chance) |
| --- | --- | --- |
| Bear | Takes x0.75, deals x1.25 | Bite 60% (x1.3), Maul 40% (x2.0) |
| Unicorn | Takes x1.15. Heal prayers on other allies x1.25 | Revivify 50% (10% HP to all, revives), Magic Horn 50% (x1.3, heals 150% of damage) |
| Cobra | Deals x1.15. Later turns are tier 1 | Fang 55% (x1.4, 50% poison), Acid Spray 45% (tier 2 magic x0.75 to all, 50% poison) |
| Phoenix (Special) | Revives KO'd allies at 1 HP each round end | Wing Attack 60% (x4.0), Phoenix Fire 40% (tier 3 magic x2.0 to all) |

Single-target abilities pick a random enemy. Revivify is not boosted by the Unicorn's own passive.

## 9. Status effects

`addStatus`, `applyStatDebuff`, `processEndOfRound`

A status with `turns: N` is removed at the end of round N + 1. Empower, Fury and Lifelink (4) therefore cover the casting round and 4 more **[run]**. Poison (5) deals damage 5 times.

| Status | Effect | If applied again |
| --- | --- | --- |
| Empower 1/2/3 | x1.5, x3, x5 | Higher rank replaces. Same or lower rank is refused, **not refreshed** **[run]** |
| Fury, Lifelink | Second hit. Heal 50% of physical damage | Refreshed |
| Poison | 5% of maximum HP at round end, minimum 1. Bosses are not immune | Refused |
| Slow | None (section 12) | Refused |
| Stat drop | Lowers one stat by `ceil(stat x (15% + 5% x (M - 1)))` for M turns | On the party: refused. On enemies: replaced |

Fire lowers STR, Frost DEF, Shock INT, Hydro MND, Darkness all four. M is the spell's tier. For an enemy orison it is `floor(level / 5)`, from 1 to 3, and the drop lands before the damage is worked out.

## 10. Limit gauge

`updateLimitGauge`, `grantKillCredit`

- +0.5 for each 1% of maximum HP lost, counting damage beyond 0 HP. Poison and Rage-doubled damage count.
- A kill gives 2 to the killer and 1 to each other living member. Poison kills give nothing **[run]**.
- At 100, Attack is replaced by the Special.
- Using a Special sets the gauge to 0 first, so kills made by the Special count toward the next one.
- Being KO'd or entering the Tavern sets it to 0. It carries between waves.

## 11. Between waves

`showItemRewardScreen`, `applyItemEffect`, `enterTavern`

- After a normal wave the player picks one of two: always Potion, plus Serum (49%) or Scroll (51%).
- **Potion:** 10% of maximum HP to living members. **Serum:** 50% of maximum MP to living members. **Scroll:** revives all KO'd members at 33%.
- After waves 15, 30, 45, 60 and 75: the Tavern. Full restore, revival, all statuses cleared, gauges reset, free class change.
- After wave 90: victory, then restart or continue to a Tavern and the Arena.

## 12. Dead, broken or ambiguous

Each needs an answer from Rett. The IDs match `docs/DECISIONS.md`.

### Broken

| ID | What happens | Where |
| --- | --- | --- |
| G-01 | **Stat drops do nothing to enemies.** An enemy's `getCurrentStat` returns the raw stat and ignores statuses. Fire, Frost, Shock, Hydro, Omni, Spellblades, Meteor Storm and Elemental Fury all show a debuff that has no effect. Drops on the party do work **[run]** | `generateEnemiesForWave` |
| G-02 | **Enemies attack each other.** An enemy whose chosen target is already KO'd picks a random living enemy, possibly itself, for its attack or bruiser ability **[run]** | `executeNextQueuedAction` |
| G-03 | **Some wins give two levels.** When poison kills the last enemy at round end, the win is handled twice **[run]**. The same happens when a Fury second hit lands on an enemy that an ally killed in between, ending the wave **[run]** | `processEndOfRound` and `endRound`; `performAttack` |
| G-04 | Slow is applied and displayed but turn order never checks it **[run]** | `startActionResolution` |
| G-05 | A wipe never enters the game-over state, so the game freezes **[run]** | `handleGameOver` |
| G-06 | The Monk's MND growth is never applied | `applyLevelUpGrowth` |

### Dead code

- Monk's Taunt and Dodge: status handling, targeting and animations exist, but no power grants them (G-07).
- Restore 1 and 2: commented out in `POWER_DATA`, `UNLOCK_SCHEDULE` and `performPower`. Nothing in the game removes poison from the party, and no enemy inflicts it (G-08).
- Orison `levelMultiplier` (1.0 to 2.75): defined, never read. All orisons use 1.25 (G-09).
- `CLASS_DESCRIPTIONS`, `nextWaveEffect`, `currentDungeon`, `actsTwice`, `isPhysicalBuff`, `doubleAttack`, boss `abilities`, `allyHealingBoost`: never affect play.

### Ambiguous

- G-10: the code gives a form 3 actions, of which 2 are uncontrolled follow-up turns. The spec says "3 uncontrolled turns".
- G-11: recasting an active Empower of the same rank is refused and still costs MP.
- G-12: statuses do not count down on the round that wins a wave. The README presents this as a feature.
- G-13: the Battle Cry heal uses the Valkyrie's maximum HP, which overheals casters and underheals a Barbarian.
- G-14: no Hydro2 for the Ninja or the Shaman. It looks like an oversight.

There are no saves. All 34 `Math.random()` calls are unseeded, one of which only places damage numbers. Every sprite and background is a hotlinked image.

## 13. README and in-game help that disagree with the code

| Text | Says | Code |
| --- | --- | --- |
| README, Potion | 20% HP | 10% |
| README, Restore | Listed as a Prayer | Disabled |
| README, Rapid | 50% strength | 45% |
| README, bosses | Act twice | King in Yellow acts three times |
| README, Arena | Less defence | DEF and MND still rise 5 per 15 waves |
| In-game help, Empower | x2, x3.5, x5 | x1.5, x3, x5 |
| In-game help, stat drops | -15% | 15% to 35%, and nothing on enemies |
