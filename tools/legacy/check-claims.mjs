// Runs the original game.js and prints evidence for the surprising claims in docs/CURRENT_GAME.md.
// Usage: node tools/legacy/check-claims.mjs path/to/game.js
import { loadLegacy } from './load-legacy.mjs';

const path = process.argv[2];
if (!path) { console.error('Usage: node tools/legacy/check-claims.mjs path/to/game.js'); process.exit(1); }

function battle(classes, wave, level = 1) {
  const g = loadLegacy(path);
  g.gameState.party = classes.map((c, i) => {
    const ch = new g.Character(`party-${i + 1}`, c);
    for (let l = 1; l <= level; l++) ch.applyLevelUpGrowth(l);
    ch.fullRestore();
    return ch;
  });
  g.gameState.currentWave = wave;
  g.gameState.enemies = g.generateEnemiesForWave(wave);
  g.gameState.currentState = 'PLAYER_COMMAND';
  return g;
}
const claims = [];
const claim = (name, fn) => claims.push([name, fn]);

claim('Elemental debuffs change nothing on enemies, but do work on the party', () => {
  const g = battle(['Sorceress'], 30, 30);
  const [enemy] = g.gameState.enemies, [hero] = g.gameState.party;
  const read = (t) => t.getCurrentStat('def');
  const before = [read(enemy), read(hero)];
  g.applyStatDebuff(enemy, 'def', 3); g.applyStatDebuff(hero, 'def', 3);
  return { enemyDef: `${before[0]} -> ${read(enemy)}`, heroDef: `${before[1]} -> ${read(hero)}`, ok: before[0] === read(enemy) && before[1] > read(hero) };
});

claim('An enemy whose target is already KO attacks a living enemy instead', () => {
  const g = battle(['Barbarian', 'Monk'], 2);
  const [a, b] = g.gameState.enemies;
  g.gameState.party[0].isAlive = false; g.gameState.party[0].currentHp = 0;
  g.setRandom(() => 0.99); // picks the last living enemy
  const hp = b.currentHp, heroHp = g.gameState.party[1].currentHp;
  g.queueAction(a.id, { type: 'Attack', casterId: a.id, targets: ['party-1'] });
  g.startActionResolution(); g.runTimers(900);
  return { attacker: a.name, victim: b.name, victimHp: `${hp} -> ${b.currentHp}`, ok: b.currentHp < hp && g.gameState.party[1].currentHp === heroHp };
});

claim('A wave won by poison at end of round levels the party up twice', () => {
  const g = battle(['Barbarian'], 1);
  const [e] = g.gameState.enemies, [hero] = g.gameState.party;
  e.currentHp = 1; e.statusEffects.push({ type: 'Poison', turns: 5 });
  g.gameState.currentState = 'ACTION_RESOLUTION';
  const before = hero.level, gauge = hero.limitGauge; g.endRound();
  return { level: `${before} -> ${hero.level}`, killCredit: hero.limitGauge - gauge, ok: hero.level === before + 2 && hero.limitGauge === gauge };
});

claim('A Fury follow-up landing after an ally ends the wave levels the party up twice', () => {
  const g = battle(['Barbarian', 'Barbarian'], 1);
  const [e] = g.gameState.enemies, [a, b] = g.gameState.party;
  a.addStatus({ type: 'Fury', turns: 4 });
  const dmg = g.calculatePhysicalDamage(a, e); e.currentHp = dmg + 1;
  let n = 0; const rolls = [0.99, 0.01]; g.setRandom(() => (n < 2 ? rolls[n++] : 0.5));
  for (const c of [a, b]) g.queueAction(c.id, { type: 'Attack', casterId: c.id, targets: [e.id] });
  g.startActionResolution(); g.runTimers();
  return { levels: [a.level, b.level], ok: a.level === 3 };
});

claim('Losing the party never sets the GAME_OVER state', () => {
  const g = battle(['Barbarian'], 1);
  g.gameState.party[0].isAlive = false; g.gameState.currentState = 'ACTION_RESOLUTION'; g.endRound(); g.runTimers();
  return { state: g.gameState.currentState, ok: g.gameState.currentState !== 'GAME_OVER' };
});

claim('Rapid can deal 0 damage, because its 0.45 multiplier applies after the floor of 1', () => {
  const g = battle(['Monk'], 1);
  const [e] = g.gameState.enemies; e.def = 9999; const hp = e.currentHp;
  g.performArt(g.gameState.party[0], 'Rapid', [e]); g.runTimers();
  return { enemyHp: `${hp} -> ${e.currentHp}`, ok: e.currentHp === hp };
});

claim('A slowed character still acts on its speed roll', () => {
  const order = (slow) => {
    const g = battle(['Barbarian', 'Monk'], 1);
    const [a, b] = g.gameState.party, [e] = g.gameState.enemies; e.currentHp = e.maxHp = 1e6;
    if (slow) a.addStatus({ type: 'Slow', turns: 5 });
    let n = 0; g.setRandom(() => [0.9, 0.1][n++] ?? 0.5);
    for (const c of [a, b]) g.queueAction(c.id, { type: 'Attack', casterId: c.id, targets: [e.id] });
    g.startActionResolution(); g.runTimers(10);
    return g.gameState.actionQueue.map((i) => i.actorId).join();
  };
  return { stillWaitingWithoutSlow: order(false), stillWaitingWithSlow: order(true), ok: order(true) === order(false) };
});

claim('Shift acts on the turn it is used, so a form gives 3 actions and 2 of them are uncontrolled follow-ups', () => {
  const g = battle(['Sylvan'], 1);
  const [s] = g.gameState.party, [e] = g.gameState.enemies; e.currentHp = e.maxHp = 1e6;
  g.queueAction(s.id, { type: 'Shift', casterId: s.id, formName: 'Bear', targets: [] });
  g.startActionResolution(); g.runTimers(3000);
  return { formTurnsLeftAfterShiftTurn: s.formTurnsRemaining, dealtDamage: 1e6 - e.currentHp, ok: s.formTurnsRemaining === 2 && e.currentHp < 1e6 };
});

claim('Empower set to 4 turns covers the casting round plus 4 more', () => {
  const g = battle(['Barbarian'], 1);
  const [h] = g.gameState.party; h.addStatus({ type: 'Empower1', turns: 4, damageMultiplier: 1.5 });
  let ends = 0;
  while (h.statusEffects.length) { g.gameState.currentState = 'ACTION_RESOLUTION'; g.endRound(); ends++; }
  return { endOfRoundsUntilGone: ends, ok: ends === 5 };
});

claim('Recasting the same Empower rank is refused, not refreshed', () => {
  const g = battle(['Barbarian'], 1); const [h] = g.gameState.party;
  h.addStatus({ type: 'Empower2', turns: 1 });
  return { recast: h.addStatus({ type: 'Empower2', turns: 4 }), turnsLeft: h.statusEffects[0].turns, ok: h.statusEffects[0].turns === 1 };
});

claim('Dragon Breath is doubled by Rage', () => {
  const g = battle(['Barbarian'], 15, 15);
  const [h] = g.gameState.party, [d] = g.gameState.enemies; h.isRaging = true;
  g.queueAction(d.id, { type: 'DragonBreath', casterId: d.id, targets: [] }); g.startActionResolution(); g.runTimers(500);
  const share = 1 - h.currentHp / h.maxHp;
  return { hpShareLost: share.toFixed(3), ok: Math.abs(share - 0.5) < 0.01 };
});

let failed = 0;
for (const [name, fn] of claims) {
  const { ok, ...evidence } = fn();
  if (!ok) failed++;
  console.log(`${ok ? 'CONFIRMED' : 'NOT CONFIRMED'}  ${name}\n            ${JSON.stringify(evidence)}`);
}
process.exit(failed ? 1 : 0);
