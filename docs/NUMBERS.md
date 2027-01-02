# Numbers proposal

Everything here is provisional unless [`DECISIONS.md`](DECISIONS.md) lists it as confirmed. The tables are generated: [`tables/legacy.md`](tables/legacy.md) for the current game, [`tables/proposal.md`](tables/proposal.md) for the proposal. This page explains the choices. Decision IDs refer to [`DECISIONS.md`](DECISIONS.md).

## How hits are counted

- **Party to enemy:** one hit is a plain Barbarian Attack with the average roll, no gear and no buffs. A full party of four lands roughly 2.6 of these a round without buffs. Fractions are deliberate: 1.5 means two hits on almost any roll, where exactly 2.0 would flip between two and three.
- **Enemy to party:** the share of maximum HP one hit removes, against a tank (Barbarian, Monk, Paladin) and a caster (Sorceress, Bishop). Hits to KO is 1 divided by the share.
- Characters are at level = wave, which is what surviving every wave gives.

## What the current game shows

- A Weakling takes about one Barbarian hit at wave 1 and more than thirty at wave 90. The wave 90 boss takes well over a hundred.
- The Sorceress's best spell overtakes the Barbarian by wave 15 and needs about a tenth of the hits by wave 90, on every enemy at once. The cause is that the spell tier (1, 2, 3, 5) multiplies the attack side of a subtraction.
- Plain enemy hits fall to about 1% of a Barbarian's HP by wave 90. Only the bruiser ability and boss breath, which are shares of HP, still matter.

## Choices

**Targets (P-01).** Party hits to kill stay nearly flat across worlds. Weaklings and Casters stay at two hits so that area damage always has a job. Bruisers rise a little to absorb later buffs. Bosses rise from 12 to 19 hits, mostly in the first three worlds. That keeps the length of a boss fight steady as Empower ranks arrive, and leaves extra actions to make bosses harder, as the spec asks. Enemy shares are the same in every world. The spec sets the bruiser's 25% and 60 to 70%, and the rest are placed around it.

**Elites have no targets.** An Elite is a Bruiser or Caster with stats x1.1 and two actions, so its numbers follow from its base. It takes about 5 hits as a Bruiser and 2 as a Caster, against the 7 to 9 first drafted for a separate Elite stat line. The danger is in the second action. An Elite Bruiser is limited to one heavy hit a round, because two on the same Sorceress, Bishop or Shaman would KO them from full HP on every wave.

**Difficulty between worlds** therefore comes from ability chances (50% to 100% for bruisers), stronger orison debuffs, boss actions and wave composition, not from bigger numbers.

**Player HP (P-02).** `base + perLevel x level`, keeping the current base HP for the eight existing classes. The per-level amounts keep the current class order, but the gap narrows: the Barbarian has twice the Sorceress's HP, where the growth table says three times. The spec's two bruiser percentages force this. In a subtractive formula, the caster takes only the DEF difference more than the tank.

**Enemy stats (P-03).** DEF and MND are carried over exactly. STR had to rise to a bit more than twice the current value. With today's STR the spec's bruiser formula lands on the 1-damage floor at wave 1 and never passes 6% of a Barbarian's HP, because DEF counts double. The table "Why enemy STR has to change" shows this. The Caster's INT needed only a small change. HP is derived from the targets by `npm run fit`.

**Spell tiers (P-05).** The multipliers become 0.7, 0.8, 0.9 and 1.2 for Omni. A Sorceress then deals about 60% of a Barbarian hit at wave 1, matches it around wave 15, and leads by about a quarter in the 40s and by about two times once she has Omni, to every enemy at once. The gap between tiers is small, so tier 3 may not justify six times the MP of tier 1. The simulator should look at that together with MP growth (P-13).

**Rage and the cap (confirmed 2026-12-27).** Rage today replaces the roll with 3.0. Replacing it with 2.0 would give only about a quarter more damage than a normal hit, for double damage taken. The rebuild instead doubles the finished damage, which also makes the x4 cap meaningful: Rage x2 and Empower 3 x2 reach it exactly.

**Paladin (P-06).** Base HP 28, STR 6, DEF 8, INT 4, MND 6. It starts with the highest DEF of any class, and its MND makes up for growing only +1 a level. The four stats add up to 24, between the Barbarian's 23 and the Monk's 25. Its heavy-hit share sits inside the tank band on every wave where Bruisers appear.

## Gear and swing

Small stat changes matter most early. The table "How sharply small stat changes swing results" shows why the first item tier gives only 1 to 5 points. A full on-band set in all four slots raises Barbarian damage by up to about half, and cuts a heavy hit on a Paladin by about a fifth. The targets assume no gear, so gear makes the run easier than the tables show. Phase 3 must decide how much of that the difficulty should expect.

## Known risks for the simulator

- **Boss fights look too deadly.** Breath at 25% to everyone every round, plus attacks, costs each member about 35% to 44% a round. With plain attacks alone a boss lasts 5 to 9 rounds. Buffs, Specials, healing and the Paladin have to close that gap, and in world 1 few of those exist. This is the strongest argument for lowering breath, which is an open question in the spec.
- **Late waves in every world** (`BBC`, `WWBC`, `CBC`) cost about 25% to 37% a round for two and a half to four rounds in the same rough arithmetic.
- **Kick** gives the Monk a full-strength area attack for free from level 30.
- **Healing** formulas are carried over and have not been checked against the new HP.

## First look from real combat

`npm run survey` plays seeded runs with the scripted player in `sim/policy.ts`. No gear, no consumables, no Tent. The table is `npm run survey -- 1000 full-restore` on 2026-12-28: the share of 1,000 runs that cleared all 90 waves with the party fully restored between waves. Each column changes one thing. Differences under about 4 points can be chance.

| Party | As built | No Elites or Supports | Elite Bruisers may use two heavy hits | No Restore |
| --- | --- | --- | --- | --- |
| Barbarian, Valkyrie, Sorceress, Bishop | 22% | 25% | 23% | 22% |
| Paladin, Barbarian, Sorceress, Bishop | 71% | 80% | 70% | 72% |
| Paladin, Monk, Shaman, Bishop | 93% | 89% | 92% | 92% |
| Ninja, Sylvan, Valkyrie, Shaman | 11% | 14% | 11% | 12% |

The placement of Elites, compared the same way (P-19). The columns are the line-ups of waves 6, 12 and 14:

| Party | C, BBC, CEC (before) | KW, EB, CBC (built) | K, EB, CBC | E, EB, CBC | K, BEC, CBC |
| --- | --- | --- | --- | --- | --- |
| Barbarian, Valkyrie, Sorceress, Bishop | 17% | 22% | 23% | 23% | 19% |
| Paladin, Barbarian, Sorceress, Bishop | 78% | 71% | 69% | 58% | 70% |
| Paladin, Monk, Shaman, Bishop | 93% | 93% | 90% | 93% | 93% |
| Ninja, Sylvan, Valkyrie, Shaman | 8% | 11% | 14% | 14% | 9% |

- **Moving Elites off wave 14** helps the first party a little and costs the second party about 7 points. That party's extra losses are at wave 60, which it now reaches with less limit gauge. That is probably the cause, but it has not been tested.
- **The heavy hit limit and Restore make no clear difference** to the result. For Restore, that may be because the scripted player only casts it in long fights.
- **Bosses end most runs**, with waves 60 and 15 the worst. Wave 60 is the first with three boss actions.
- **Recovery between waves decides the run.** With wounds carried over (200 runs), every party's median run ends in the first world. The real game will sit between the two, because consumables, Tents and gear arrive with the run layer.

The scripted player is simple, so read these as rough. Phase 3 is the real balance pass.

## Phase 3: what the simulator shows

`npm run sim` plays 2,000 seeded runs for each reference party and writes [`tables/simulation.md`](tables/simulation.md): clear rates by world, where runs end, hits to kill and hit shares as played, and every wave. `npm run sim -- --runs 400 --set path=value` tries a value without editing a file, and every table below was made that way. Differences under about 5 points at 400 runs can be chance.

**Assumptions (P-20, P-21).** Between waves the party follows the spec's reward table: one consumable after each wave that offers one, a Tent when the scripted player pitches it, the Tavern after each boss. No gear at all, so the results are a floor. The target is 25% to 50% of runs clearing every wave, with no world stopping more than 15% of the parties entering it.

**Result: the exit test is not met yet.** Share of runs clearing all 90 waves:

| Party | Phase 2 numbers, real recovery | After this pass (2,000 runs) | What still fails |
| --- | --- | --- | --- |
| Barbarian, Valkyrie, Sorceress, Bishop | 1% | 31% | Worlds 2, 3, 4 (78% to 83%) and 6 (73%) |
| Paladin, Barbarian, Sorceress, Bishop | 8% | 49% | World 6 (70%) |
| Paladin, Monk, Shaman, Bishop | 64% | 64% | Too easy overall; world 6 (76%) |
| Ninja, Sylvan, Valkyrie, Shaman | 0% | 36% | World 6 (66%) |

Ordinary waves are sound: parties walk into them at about 80% HP and almost never lose there. Nearly every loss is at a boss.

### What changed, and the run for each

Each row adds to the ones above it. 400 runs a party.

| Change | Barb, Valk, Sorc, Bish | Pal, Barb, Sorc, Bish | Pal, Monk, Sham, Bish | Ninja, Sylv, Valk, Sham |
| --- | --- | --- | --- | --- |
| Phase 2 data with real recovery | 1% | 8% | 64% | 0% |
| The scripted player uses Sylvan forms (it never shifted) | 1% | 8% | 64% | 4% |
| A level-up adds the HP and MP it grants (P-22) | 9% | 40% | 86% | 30% |
| Bosses pick a target for each attack (P-18) | 14% | 36% | 87% | 36% |
| The scripted player only uses Rage when it is safe or finishes a target | 15% | about the same | about the same | 36% |
| Nirvana Fist loses Fury and Lifelink (since undone), a raging Barbarian takes x1.5 damage that round | 24% | 43% | 67% | 35% |
| A raging Barbarian takes x1.25 damage that round (P-23) | 32% | 47% | 68% | 36% |

Tried and not adopted:

| Change | Barb, Valk, Sorc, Bish | Pal, Barb, Sorc, Bish | Pal, Monk, Sham, Bish | Ninja, Sylv, Valk, Sham | Why not |
| --- | --- | --- | --- | --- | --- |
| Breath at 20%, was 25% (before the class changes) | 21% | 65% | 92% | 46% | It lifts the strong parties as much as the weak ones. The gap between classes was the real problem |
| Breath at 15% | 43% | 83% | 98% | 63% | The same |
| King in Yellow with two actions | 31% | 50% | 80% | 47% | It fixes world 6 (84%, 79%, 93%, 84%), but it is Rett's call (S-01) |
| Shoggoth heavy hit at 75%, Elder Thing orison at 60% | 28% | 47% | 70% | 42% | Too small to matter |

### Classes

The standard party with one class changed, at breath 25% and with the boss targeting change. 300 runs each, so read these to about 6 points.

| Front slot (with Valkyrie, Sorceress, Bishop) | Clears all waves |
| --- | --- |
| Paladin | 85% |
| Monk, after the Nirvana Fist change (96% before, at breath 20%) | 51% |
| Sylvan | 51% |
| Barbarian, Rage at x1.25 (15% at x2) | 32% |
| Ninja | 24% |

- **A character who only attacks scores about the same as the Barbarian did.** A Paladin stripped of Challenge and Auras cleared 44% at breath 20%, where the Barbarian cleared 36%. Rage at x2 damage taken was worth less than nothing.
- **Paladin.** Without Challenge it fell from 98% to 76%, without Auras to 93%, without both to 44%. Challenge on a boss turns all its attacks into half-damage hits on the best-armoured character for the whole fight (S-02).
- **Other slots,** at breath 20%: the Shaman in the Sorceress's place 4%, a second Barbarian in the Valkyrie's place 2%, a Valkyrie in the Bishop's place 69% against 36%. Battle Cry gives the whole party Empower 3 and Fury.
- **Specials decide boss fights.** Gauges carry from wave to wave, so a party arrives with them nearly full and most bosses fall in about 3 rounds, against the 5 to 9 the targets imply. Bosses took 8 to 9 hits as played against a target of 12 to 19.

### Second look at the classes (after the first commit)

300 runs each with the data as committed, so read these to about 6 points.

| Party | Clears all waves |
| --- | --- |
| Paladin, Monk, Shaman, Bishop (reference) | 64% |
| Barbarian, Monk, Shaman, Bishop | 2% |
| Paladin, Barbarian, Shaman, Bishop | 43% |
| Paladin, Sylvan, Shaman, Bishop | 38% |
| Paladin, Ninja, Shaman, Bishop | 31% |
| Paladin, Monk, Sorceress, Bishop | 79% |
| Paladin, Monk, Shaman, Valkyrie | 87% |
| Barbarian, Valkyrie, Sorceress, Bishop (reference) | 31% |
| Barbarian, Valkyrie, Ninja, Bishop | 47% |
| Barbarian, Valkyrie, Shaman, Bishop | 9% |

- **The Paladin carries a party.** Taking it out of the strongest party drops it from 64% to 2%. A round limit on Challenge against bosses was built and tested and does not change this (P-24), so it is switched off and the spec's rule stands. The whole kit does it, on ordinary waves as much as on bosses (S-02).
- **The Ninja is not weak.** In the Sorceress's place it does better than she does, 47% against 31%. It only looked weak in the front slot, where its HP is too low. No change made.
- **The Shaman is weak because its party runs out of damage, not because of when it learns things.** With the Shaman for the Sorceress, bosses last 3.5 to 3.8 rounds in place of about 3 and the party loses the race. Tried: Fire 2 at level 16 and Heal 2 at 18 (both were 25) with the first-tier spells at 8, which gave 10%, and the same with INT growth of 3 on odd levels, which gave 14%. That is too little to justify breaking the rule that class stats match the original, so neither was adopted (S-03).
- **Specials were not changed beyond Nirvana Fist.** They are what ends boss fights in 3 rounds. Meteor Storm is worth about 17 tier 3 spell hits, Bloodfury about 9 attacks, and Battle Cry gives the whole party Empower 3 and Fury. Cutting them makes every boss fight longer and so deadlier, which means retuning breath and boss attacks with them. That is a decision about how long a boss fight should be, and it is Rett's (S-05).

### Hit shares as played

In `tables/simulation.md`. Bruiser and boss hits on tanks come in under their bands (heavy hit 16% against 22% to 28%, boss basic 11% against 17% to 24%) because Challenge and Protection are in force most of the time. Hits on casters sit inside their bands, apart from boss basics in the later worlds, which Frost and Fire stat drops pull down to about 40%.

### Chivalrous Code at 50% (confirmed by Rett, 2026-12-28)

2,000 runs a party, share clearing all waves, at 60% and then at 50%: Barbarian, Valkyrie, Sorceress, Bishop 31% and 31% (it has no Paladin). Paladin, Barbarian, Sorceress, Bishop 49% and 52%. Paladin, Monk, Shaman, Bishop 64% and 66%. Ninja, Sylvan, Valkyrie, Shaman 36% and 36%. The change makes no difference the simulator can see: the margin is 2 points. The earlier test that pointed at Chivalrous Code removed it altogether, which is a much bigger change. Rett has paused further balance changes until people have played, so nothing else follows from this for now.

### Rett's settings: Nirvana Fist keeps Fury and Lifelink, Rage at 1.5 times damage taken (2026-12-28)

Rett restored the two blessings the first pass removed from Nirvana Fist, and set the damage a raging Barbarian takes that round to 1.5 times. 2,000 runs a party, share clearing all waves, before and after both:

| Party | Before | After |
| --- | --- | --- |
| Barbarian, Valkyrie, Sorceress, Bishop | 31% | 25% |
| Paladin, Barbarian, Sorceress, Bishop | 52% | 44% |
| Paladin, Monk, Shaman, Bishop | 66% | 89% |
| Ninja, Sylvan, Valkyrie, Shaman | 36% | 36% |

With Nirvana Fist alone restored, the Monk party was already at 89%. Rage at 1.5 accounts for the two Barbarian parties. These are the scripted player's numbers and balance changes are paused, so nothing was done about them. This table replaces the figures further up wherever they differ: `tables/simulation.md` has the current state.

### Phase 4: Tents do not revive, and a Scroll is not always offered (Rett, 2026-12-28)

Rett set both rules after the phase 4 report (`DECISIONS.md`, Confirmed, and P-29). A Tent now restores the living only. A Scroll joins the offer after one normal wave in three, where the simulator used to find one after every normal wave. 2,000 runs a party, share clearing all waves, with each change alone and then both:

| Party | Before | Tent only | Scroll only | Both |
| --- | --- | --- | --- | --- |
| Barbarian, Valkyrie, Sorceress, Bishop | 25% | 24% | 20% | 12% |
| Paladin, Barbarian, Sorceress, Bishop | 44% | 42% | 42% | 34% |
| Paladin, Monk, Shaman, Bishop | 89% | 89% | 86% | 82% |
| Ninja, Sylvan, Valkyrie, Shaman | 36% | 33% | 29% | 25% |

Each change alone costs little, because the other still brought the fallen back. Together they cost 7 to 13 points, and the party without a Paladin loses half its clears, mostly in the first two worlds (86% and 81% of parties clearing them before, 75% and 59% now). That is the intended effect: a KO now lasts. The differences between single columns are near the margin of 2 points.

These are the scripted player's numbers, with no gear, and it does not play around a KO: it never holds a Tent back, and it revives in battle only as it did before. Balance changes are paused, so nothing else was changed. The "both" column is what `tables/simulation.md` now shows, and it replaces the figures further up wherever they differ.

### Late common enemies (confirmed by Rett, 2026-12-31)

Rett's playtest ended at wave 90 with Paladin, Barbarian, Sorceress, Valkyrie, and Rett asked whether common enemies have enough HP near the end, since the old game assumed Empower on the physical attackers. The log and the numbers agree.

- **The old game.** Common enemies outgrew plain attacks and Empower made up for it. At wave 75 a Bruiser took 23.5 plain Barbarian Attacks, or 4.7 with Empower 3 (x5). At wave 90 it took 64.4, or 12.9.
- **The rebuild before this change.** The targets counted plain attacks and stayed flat, so Empower 3 (x2) halved them: a Bruiser fell to about 2.1 Empowered Attacks and a Weakling to 0.75. Gear comes on top. In the log an Empowered Rage did about 1,600 to Shoggoths with 933 to 997 HP.
- **The change.** Common enemy HP is multiplied by 1.25, 1.5 and 1.75 in worlds 4, 5 and 6. In world 6 a Bruiser now takes about 3.7 Empowered Attacks and a Weakling 1.3, still without gear. Of the 20 enemies that died in their first round in waves 78 to 89 of the log, 9 would have lived through the same damage.

The simulator's own runs wear no gear and seldom Empower for ordinary waves, so they understate the problem. `sim/geared.ts` plays the run layer with offered gear worn and Empower kept on the two strongest attackers. 1,000 runs a party, before and after:

| Party | World 6 enemies that fell to one hit | Rounds a wave, world 6 | HP walking in to the King | Beat the King | Clear all waves |
| --- | --- | --- | --- | --- | --- |
| Paladin, Barbarian, Sorceress, Valkyrie (Rett's) | 45%, 16% | 1.4, 1.8 | 90%, 83% | 94%, 86% | 88%, 80% |
| Barbarian, Valkyrie, Sorceress, Bishop | 38%, 12% | 1.6, 2.0 | 85%, 85% | 79%, 80% | 29%, 26% |
| Paladin, Barbarian, Sorceress, Bishop | 44%, 14% | 1.5, 1.9 | 85%, 77% | 85%, 75% | 64%, 52% |
| Paladin, Monk, Shaman, Bishop | 38%, 19% | 1.4, 1.9 | 92%, 80% | 97%, 84% | 93%, 79% |
| Ninja, Sylvan, Valkyrie, Shaman | 26%, 15% | 1.7, 2.0 | 86%, 85% | 85%, 82% | 46%, 41% |

For comparison, 3% to 17% of enemies fall to one hit in world 1 and 26% to 45% did in world 6. World 5 went from 25% to 51% down to 16% to 24%.

The official runs without gear (`tables/simulation.md`), 2,000 a party, share clearing all waves, before and after: Barbarian, Valkyrie, Sorceress, Bishop 12% and 11%. Paladin, Barbarian, Sorceress, Bishop 34% and 29%. Paladin, Monk, Shaman, Bishop 82% and 62%. Ninja, Sylvan, Valkyrie, Shaman 25% and 18%. Rett's party, run separately: 73% and 64%.

Tried at 400 runs and not chosen, for Rett's party with gear:

| HP in worlds 4, 5, 6 | One-hit kills, worlds 4, 5, 6 | Beat the King | Clear all waves |
| --- | --- | --- | --- |
| x1, x1, x1 (as published) | 34%, 52%, 45% | 93% | 87% |
| x1, x1, x1.5 | 34%, 52%, 23% | 88% | 81% |
| x1, x1, x2 | 34%, 52%, 13% | 86% | 78% |
| **x1.25, x1.5, x1.75** | 23%, 24%, 15% | 87% | 80% |
| x1.3, x1.6, x2 | 21%, 21%, 13% | 86% | 78% |
| x1.5, x1.75, x2 | 18%, 16%, 13% | 87% | 80% |
| x1.5, x2, x2.5 | 18%, 14%, 10% | 84% | 77% |

World 5 had the most one-hit kills, so a change to world 6 alone leaves a gap. Above x1.75 there is little left to gain. The King's own numbers are unchanged. He gets harder only because parties arrive more worn.

**Annihilate and stat drops.** It takes 25% of each target's maximum HP and uses none of the King's stats, so Omni cannot weaken it. That is the rule in the current game and the spec's open question, not a bug. Protection, Guard and Rage do change it.

### Zen at 17% (Rett, 2026-12-31)

Rett lowered the Monk's Zen from 27% to 17% of maximum HP, together with the enemy HP above. Share of runs clearing all waves with `sim/geared.ts` (1,000 runs a party):

| Party | Before both | Enemy HP only | Zen only | Both |
| --- | --- | --- | --- | --- |
| Paladin, Monk, Shaman, Bishop | 93% | 79% | 93% | 78% |
| Monk, Valkyrie, Sorceress, Bishop | 73% | 65% | 71% | 63% |
| Barbarian, Monk, Shaman, Bishop | 36% | 21% | 35% | 19% |

Without gear, at 2,000 runs with the new enemy HP, Zen at 27% and then 17%: 62% and 61%, 40% and 40%, 2% and 2%. The simulator barely sees the change: every difference is within about 2 points. Its Monk uses Zen only below 45% HP and never stalls to heal (S-04), so a player who leans on Zen will feel it more than these numbers show.

### Spells at +25% (Rett, 2026-12-31)

Every damaging player Spell has a 1.25 multiplier on finished damage. Average damage to one Weakling, no gear or buffs, before and after:

| Wave | Sorceress | Shaman | Ninja | Weakling HP |
| --- | --- | --- | --- | --- |
| 1 | 7 to 9 | 6 to 8 | 5 to 6 | 19 |
| 30 | 106 to 133 | 64 to 80 | 44 to 55 | 149 |
| 60 | 244 to 305 | 151 to 189 | 104 to 130 | 356 |
| 90 | 550 to 688 | 220 to 275 | 151 to 189 | 734 |

Share of runs clearing all waves with gear and Empower kept up (`sim/geared.ts`, 1,000 runs a party):

| Party | Before | After |
| --- | --- | --- |
| Monk, Valkyrie, Sorceress, Bishop | 63% | 68% |
| Paladin, Barbarian, Sorceress, Valkyrie | 80% | 81% |
| Paladin, Monk, Shaman, Bishop | 78% | 78% |
| Barbarian, Monk, Shaman, Bishop | 19% | 18% |
| Ninja, Sylvan, Valkyrie, Shaman | 41% | 43% |
| Barbarian, Ninja, Valkyrie, Bishop | 32% | 33% |

Without gear, at 2,000 runs (`tables/simulation.md`): Barbarian, Valkyrie, Sorceress, Bishop 11% to 15%. Paladin, Barbarian, Sorceress, Bishop 29% to 36%. Paladin, Monk, Shaman, Bishop 61% to 62%. Ninja, Sylvan, Valkyrie, Shaman 18% both times. Differences of 2 to 3 points are noise. The Sorceress gains. Shaman and Ninja parties barely move, because Spells are a small part of what those classes do for the scripted player.

### Bigger numbers (confirmed by Rett, 2027-01-01)

Everything a wave does to HP is multiplied by one scale, x1 at wave 1 to x3 at wave 90, on both sides. `tables/proposal.md`, "The numbers a player sees", has the new sizes. At wave 90 the original game gave a Barbarian 9,999 HP and a Weakling 9,700. This gives 7,656 and 5,038, the Weakling's with the longer waves below.

The fights should not change, so this was run on its own, with today's enemy HP, at 5,000 runs a party without gear. Share of entrants clearing each world:

| Party | Scale | 1 | 2 | 3 | 4 | 5 | 6 | All waves |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Barbarian, Valkyrie, Sorceress, Bishop | off | 78% | 65% | 73% | 71% | 86% | 65% | 15% |
| | on | 78% | 65% | 74% | 72% | 84% | 63% | 14% |
| Paladin, Barbarian, Sorceress, Bishop | off | 99% | 92% | 83% | 87% | 91% | 61% | 36% |
| | on | 99% | 92% | 82% | 87% | 91% | 61% | 36% |

What is left is rounding, which sends a seed down another path now and then.

### Longer late waves (confirmed by Rett, 2027-01-01)

Common enemy HP in worlds 4, 5 and 6 goes from x1.25, x1.5, x1.75 to x1.75, x2.75, x4 (Bruisers x1.75, x2.5, x3), and common enemies do 5%, 5% and 10% less damage there. `sim/geared.ts`, 1,000 runs a party, before (Spells at +25%) and after (with the number scale too):

| Party | Rounds a wave, worlds 4, 5, 6 | World 6 enemies that fell to one hit | HP lost a wave, world 6 | Clear world 6 | Clear all waves |
| --- | --- | --- | --- | --- | --- |
| Paladin, Barbarian, Sorceress, Valkyrie (Rett's) | 1.5, 1.5, 1.7 to 1.8, 2.0, 2.3 | 21% to 4% | 14% to 17% | 85% to 86% | 81% to 82% |
| Barbarian, Valkyrie, Sorceress, Bishop | 1.7, 1.6, 1.8 to 1.9, 2.1, 2.5 | 18% to 1% | 21% to 26% | 74% to 81% | 33% to 32% |
| Paladin, Barbarian, Sorceress, Bishop | 1.5, 1.6, 1.8 to 1.9, 2.0, 2.4 | 21% to 3% | 15% to 19% | 67% to 71% | 55% to 57% |
| Paladin, Monk, Shaman, Bishop | 1.5, 1.7, 1.9 to 1.8, 2.2, 2.7 | 19% to 2% | 18% to 27% | 82% to 78% | 78% to 74% |
| Ninja, Sylvan, Valkyrie, Shaman | 1.6, 1.7, 2.0 to 1.9, 2.3, 2.8 | 14% to 3% | 23% to 34% | 75% to 70% | 43% to 37% |

Without gear, at 2,000 runs (`tables/simulation.md`), share clearing all waves: 15% to 17%, 36% to 37%, 62% to 52%, 18% to 17%, in the order of that table.

- **Why the damage cut is small.** With the full HP and no cut, clear rates fell by 5 to 29 points. With a cut of 10% to 20% they rose by 6 to 14. A longer wave also gives more time to heal and charge Specials, which pays back part of the extra hits.
- **MP does not need help.** Parties walk into late waves with about 94% MP before and after.
- **Bosses.** Their HP, damage and length are unchanged: 2.1 to 2.6 rounds with the King before, 2.4 to 2.6 after. 75% to 87% beat him before and 82% to 89% after.
- **Bruisers are held back.** At x4 a world 6 Bruiser had more HP than the King in Yellow (12,749 against 11,959 at the new size).
- **A stronger version.** x1.75, x3 and x5 for everything but Bruisers gave 2.5 to 3.2 rounds in world 6, and the Ninja party fell further, to 32% of runs clearing all waves.

### The Adventurer (2027-01-01)

`docs/tables/adventurer.md`, from `npx tsx sim/adventurer.ts`: each class in the same seat of the same party, with gear and Empower kept up. Unlike the main simulator this one wears gear, because the class is nothing without it. The numbers below are from before the item tiers of 2027-01-02, which lifted every class in that table.

- **Its Attack is 83 to 92% of a Barbarian's** in the best gear of the wave, and its best single hits, Vampire and Steam Jet, cost 20 MP to land a little below a free Rage.
- **Bonk!, Exploit, Headbutt and Ambush do less than its own Attack.** They are worth it for what they add: a stat drop, going first, or double damage to a target with a condition.
- **Smash with a stash axe at wave 1** does over half of a world 1 boss's HP, against a fifth for a plain Attack with the same axe. It fades by world 3.
- **It fills the attacker and caster seats, and not the healer's.** At 600 runs, starting gear included, it clears all waves in 40% of runs as the attacker (Barbarian 57%, Ninja 47%, Paladin 22%) and 43% as the caster (Sorceress 57%, Shaman 44%, Ninja 25%). As the only healer it clears 1%, or 9% when it gets gear first (Bishop 57%, Shaman 8%), because it cannot heal until it finds a circlet or light armor.
- **The early waves are its weak spot.** It averages 74 to 76 waves, where the Barbarian and Sorceress average 81 to 82.
- **More HP or MP hardly moved it.** HP at 20 a level or double the flat MP growth changed clear rates by less than the margin at 200 runs, so it kept the lower numbers.

The scripted player picks gear by its plain numbers and does not plan a loadout, which is most of what a person would enjoy about the class. Read its results as a floor.

### Starting gear (Rett, 2027-01-01)

A Simple Rod and Robe for the Sorceress, Bishop and Shaman, and a Simple Club or Knife and a Tunic for everyone else. 2,000 runs a party in the simulator, where nobody finds other gear. Before and after:

| Party | World 1 | World 2 | World 3 | All waves |
| --- | --- | --- | --- | --- |
| Barbarian, Valkyrie, Sorceress, Bishop | 78% to 81% | 64% to 67% | 73% to 75% | 17% to 19% |
| Paladin, Barbarian, Sorceress, Bishop | 99% to 99% | 92% to 93% | 82% to 85% | 37% to 39% |
| Paladin, Monk, Shaman, Bishop | 97% to 97% | 99% to 100% | 99% to 99% | 52% to 52% |
| Ninja, Sylvan, Valkyrie, Shaman | 80% to 84% | 80% to 82% | 82% to 85% | 17% to 20% |

A small help in the early worlds, and next to nothing later. In play the items are replaced after the first few gear waves.

### Item tiers and working passives (Rett, 2027-01-02)

Five tiers of items, and passives that do something. `sim/geared.ts`, 1,000 runs a party, before and after. The player in it wears what it is offered and keeps Empower up:

| Party | Clear world 1 | 2 | 3 | 4 | 5 | 6 | Clear all waves |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Barbarian, Valkyrie, Sorceress, Bishop | 85% to 86% | 79% to 80% | 79% to 87% | 84% to 91% | 92% to 96% | 81% to 93% | 34% to 49% |
| Paladin, Barbarian, Sorceress, Bishop | 99% to 99% | 97% to 99% | 91% to 93% | 95% to 98% | 98% to 98% | 71% to 88% | 58% to 76% |
| Paladin, Monk, Shaman, Bishop | 99% to 98% | 100% to 100% | 100% to 100% | 99% to 99% | 97% to 99% | 76% to 93% | 72% to 89% |
| Ninja, Sylvan, Valkyrie, Shaman | 86% to 88% | 89% to 93% | 91% to 94% | 95% to 96% | 89% to 97% | 70% to 90% | 41% to 65% |

- **It is the effects, not the stats.** With the new items and every passive switched off, the four parties clear 39%, 60%, 79% and 43% of 300 runs, close to before.
- **No single effect is to blame.** At 200 runs, leaving out Orange items, the healing effects, the limit gauge effects or poison each moved a party by 9 points at most, where the margin is 7.
- **Smaller items did not undo it.** Blue, Purple and Orange at 1.05, 1.2 and 1.4 with a smaller Green bonus gave 47%, 80%, 88% and 60% of 300 runs.
- **Nothing was made harder to match**, because balance changes wait for playtests.
- **`docs/tables/adventurer.md`** was run again with the new items.

### Feral and shifting between forms (Rett, 2027-01-02)

No number changed. A Sylvan now picks Feral, another form or a ready Special on each turn in a form, where it used to act alone. `sim/geared.ts`, 1,000 runs, Ninja, Sylvan, Valkyrie, Shaman: 65% to 71% clear all waves. The other reference parties have no Sylvan. Beside other parties, `docs/tables/adventurer.md` has it in each seat. Without gear (`docs/tables/simulation.md`, 2,000 runs) the same party goes from 21% to 31%. Likely reasons, not tested apart: the Special no longer waits for a form to end, and Unicorn is there the moment the party is in trouble.

### What is left for the exit test

Paused by Rett until people have played the 2D build. As it stands, one party of four is inside the target (Ninja, Sylvan, Valkyrie, Shaman at 36%). The two Barbarian parties clear 25% and 44% but lose 16% to 26% of entrants at a boss in worlds 2 to 4, against 15%. Paladin, Monk, Shaman, Bishop clears 89%, far above the 50% ceiling.
