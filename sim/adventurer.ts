/**
 * Puts each class in the same seat of the same party and compares them, with gear and Empower kept up.
 * The class under test wears gear to suit the seat. Writes docs/tables/adventurer.md.
 *   npx tsx sim/adventurer.ts            600 runs a party
 *   npx tsx sim/adventurer.ts 100        a quick look: prints and writes nothing
 *   npx tsx sim/adventurer.ts 100 --only adventurer    just one class
 *   npx tsx sim/adventurer.ts 100 --set classes.adventurer.hp.perLevel=17 --set skills.vampire.mpCost=30
 */
import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { magicDamage, physicalDamage } from '../engine/damage';
import { statsWith } from '../engine/party';
import { emptyEquipment, fitsSlot, gearBonuses, kitOf, proficiencyOf, skillsFrom, type Equipment, type Slot } from '../engine/gear';
import type { Content } from '../engine/content';
import { playGeared, plainTaste, type Taste, type Tastes } from './geared-run';
import { averageRoll, foe } from './measure';
import { withChanges } from './variant';

const FULL = 600, ME = 'adventurer';
const args = process.argv.slice(2), sets = args.flatMap((a, i) => (a === '--set' ? [args[i + 1]!] : []));
const content = withChanges(sets), per = content.waves.wavesPerWorld, worlds = content.waves.worlds;

interface Seat { name: string; party: (x: string) => string[]; taste: Taste; classes: string[] }
const only = args.indexOf('--only'), all = content.classes.map((c) => c.id).filter((id) => only < 0 || id === args[only + 1]);
const SEATS: Seat[] = [
  { name: 'Attacker, with a Paladin, Sorceress and Bishop', party: (x) => ['paladin', x, 'sorceress', 'bishop'], taste: { str: 2, int: 0 }, classes: all },
  { name: 'Caster, with a Paladin, Barbarian and Bishop', party: (x) => ['paladin', 'barbarian', x, 'bishop'], taste: { str: 0, int: 2 }, classes: all },
  { name: 'Healer, with a Paladin, Barbarian and Sorceress', party: (x) => ['paladin', 'barbarian', 'sorceress', x], taste: { str: 0, int: 2 }, classes: all },
];
/** Ways to dress the Adventurer, beyond fitting the seat and sharing gear evenly. */
const LOOKS: Record<string, Partial<Taste>> = { '': {}, 'gets gear first': { pull: 2 }, 'STR and INT alike, gets gear first': { str: 1.5, int: 1.5, pull: 2 } };

interface Job { seat: number; classId: string; look: string; from: number; to: number }
interface Result { runs: number; won: number; waves: number; /** By world. */ damage: number[]; healing: number[]; turns: number[]; ko: number; used: Record<string, number> }

function work({ seat, classId, look, from, to }: Job): Result {
  const out: Result = { runs: 0, won: 0, waves: 0, damage: worlds.map(() => 0), healing: worlds.map(() => 0), turns: worlds.map(() => 0), ko: 0, used: {} };
  const s = SEATS[seat]!, party = s.party('?'), id = ['red', 'blue', 'green', 'yellow'][party.indexOf('?')]!;
  const tastes: Tastes = (m) => (m.id === id && m.classId === ME ? { ...s.taste, ...LOOKS[look] } : plainTaste(m));
  for (let i = from; i < to; i++) {
    out.runs++;
    const game = playGeared(content, s.party(classId), `seat-${i}`, ({ start, events, won }) => {
      const w = Math.floor((start.wave - 1) / per), foes = new Set(start.enemies.map((e) => e.id)), size = content.combat.numberScale.base + content.combat.numberScale.perWave * (start.wave - 1);
      if (won) out.waves++;
      for (const e of events) {
        if (e.type === 'damage' && e.source === id && foes.has(e.target)) out.damage[w]! += e.amount / size;
        if (e.type === 'heal' && e.source === id) out.healing[w]! += e.amount / size;
        if (e.type === 'ko' && e.target === id) out.ko++;
        if (e.type === 'action' && e.actor === id) { out.used[e.name] = (out.used[e.name] ?? 0) + 1; }
      }
      // A turn is a round this character began standing. Kitchen Sink is many actions in one turn, so rounds are counted instead.
      out.turns[w]! += events.filter((e) => e.type === 'round-start').length;
    }, tastes);
    if (game.run!.phase === 'victory') out.won++;
  }
  return out;
}

const self = fileURLToPath(import.meta.url);
const inChild = (job: Job): Promise<Result> => new Promise((resolve, reject) => {
  execFile(process.execPath, [...process.execArgv, self, '--worker', JSON.stringify(job), ...sets.flatMap((s) => ['--set', s])], { maxBuffer: 1 << 26 }, (error, stdout) => (error ? reject(error) : resolve(JSON.parse(stdout) as Result)));
});
const table = (head: string[], rows: (string | number)[][]): string => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
const nameOf = (id: string): string => content.classes.find((c) => c.id === id)!.name;

/** A late axe brought from the stash to wave 1. */
function axeRows(c: Content): string[][] {
  const axe = { ...emptyEquipment(), mainHand: 'the-last-argument' }, smash = c.skills.find((s) => s.id === 'smash')!.effects[0]!;
  const times = smash.do === 'damage' ? smash.weaponStrMultiplier ?? 1 : 1;
  return [1, 15, 30, 45, 60, 75, 90].map((wave) => {
    const boss = foe('boss', wave), hit = (id: string, extra = 1): number => {
      const b = gearBonuses(c, axe, id), h = statsWith(c, id, wave, b);
      return physicalDamage({ level: wave, str: h.str + b.str * (extra - 1) }, boss, averageRoll, c.combat);
    };
    const pct = (n: number): string => `${Math.round((100 * n) / boss.maxHp)}%`;
    return [String(wave), pct(hit('barbarian')), pct(hit('barbarian') * c.combat.rage.damageMultiplier), pct(hit(ME)), pct(hit(ME, times))];
  });
}

/** The hardest one hit of each Skill, in the best gear of its wave that grants it, beside what other classes do in theirs. Damage to one Bruiser. */
function hitRows(c: Content): string[][] {
  const waves = [10, 32, 50, 65, 80, 90], inBand = (wave: number, slot: string) => c.items.filter((i) => i.slot === slot && i.band[0] <= wave && wave <= i.band[1]);
  const power = (classId: string, wave: number, e: Equipment, abilityId: string): number => {
    const b = gearBonuses(c, e, classId), h = statsWith(c, classId, wave, b), t = foe('bruiser', wave), kit = kitOf(c, e, classId);
    return c.actions.find((a) => a.id === abilityId)!.effects.reduce((sum, x) => {
      if (x.do !== 'damage') return sum;
      if (x.formula === 'spell') return sum + x.multiplier * magicDamage(h, t, c.combat.spellTierPower[String(x.tier)]!, averageRoll, c.combat);
      const str = h.str + (kit?.weaponStr ?? 0) * ((x.weaponStrMultiplier ?? 1) - 1), used = x.offense === 'str-plus-int' ? str + h.int : x.offense ? Math.max(str, h.int) : str;
      return sum + x.multiplier * (1 + (x.bleed ? x.bleed.turns * x.bleed.damageShare : 0)) * physicalDamage({ level: wave, str: used }, { level: wave, def: t.def * (1 - (x.defIgnored ?? 0)) }, averageRoll, c.combat);
    }, 0);
  };
  const best = (classId: string, wave: number, abilityId: string, needs: (e: Equipment) => boolean): number => {
    const p = proficiencyOf(c, classId), fits = (slot: Slot) => [null, ...[...inBand(wave, slot), ...(slot === 'offHand' ? inBand(wave, 'mainHand') : [])].filter((i) => fitsSlot(i, slot, p)).map((i) => i.id)];
    let top = 0;
    for (const mainHand of fits('mainHand')) for (const offHand of fits('offHand')) {
      if (offHand && c.items.some((i) => i.id === mainHand && i.slot === 'mainHand' && i.twoHanded)) continue;
      for (const armor of fits('armor')) for (const head of fits('head')) { const e = { mainHand, offHand, armor, head }; if (needs(e)) top = Math.max(top, power(classId, wave, e, abilityId)); }
    }
    return top;
  };
  const row = (name: string, one: (wave: number) => number): string[] => [name, ...waves.map((w) => { const n = one(w); return n ? String(Math.round(n)) : '-'; })];
  const always = (): boolean => true, ofLevel = (wave: number): string => c.classes.find((x) => x.id === 'sorceress')!.abilities.filter((a) => a.level <= wave && a.id.startsWith('fire')).at(-1)!.id;
  return [
    row('Barbarian Attack', (w) => best('barbarian', w, 'attack', always)), row('Barbarian Rage', (w) => best('barbarian', w, 'attack', always) * c.combat.rage.damageMultiplier),
    row('Ninja Fire Blade', (w) => best('ninja', w, 'fire-blade', always)), row('Sorceress, best Fire', (w) => best('sorceress', w, ofLevel(w), always)),
    row('**Adventurer** Attack', (w) => best(ME, w, 'attack', always)),
    ...c.skills.filter((s) => s.effects.some((e) => e.do === 'damage')).map((s) => row(`${s.name} (${s.mpCost} MP)`, (w) => best(ME, w, s.id, (e) => skillsFrom(c, e).includes(s.id)))),
  ];
}

const worker = args.indexOf('--worker');
if (worker >= 0) process.stdout.write(JSON.stringify(work(JSON.parse(args[worker + 1]!) as Job)));
else {
  const runs = args[0] && !args[0].startsWith('--') ? Number(args[0]) : FULL;
  const cases = SEATS.flatMap((s, seat) => s.classes.flatMap((classId) => (classId === ME ? Object.keys(LOOKS) : ['']).map((look) => ({ seat, classId, look, from: 0, to: runs }))));
  const results = new Map<Job, Result>();
  let next = 0;
  const lane = async (): Promise<void> => { for (let j = cases[next++]; j; j = cases[next++]) results.set(j, await inChild(j)); };
  await Promise.all(Array.from({ length: availableParallelism() }, lane));
  const sum = (l: number[]): number => l.reduce((a, b) => a + b, 0);
  const sections = SEATS.map((s, seat) => {
    const mine = cases.filter((c) => c.seat === seat).map((c) => ({ c, r: results.get(c)! })).sort((a, b) => b.r.won - a.r.won);
    return `## ${s.name}\n\n${table(['Class in the seat', 'Clears all waves', 'Waves cleared', ...worlds.map((_, i) => `Damage a round, world ${i + 1}`), 'Healing a round', "KO'd, a run"],
      mine.map(({ c, r }) => [c.classId === ME ? `**${nameOf(ME)}**${c.look && `, ${c.look}`}` : nameOf(c.classId), `${Math.round((100 * r.won) / r.runs)}%`, (r.waves / r.runs).toFixed(0),
        ...worlds.map((_, w) => (r.turns[w] ? Math.round(r.damage[w]! / r.turns[w]!) : '-')), Math.round(sum(r.healing) / sum(r.turns)), (r.ko / r.runs).toFixed(1)]))}\n\nWhat the ${nameOf(ME)} did, as a share of its actions: ${mine.filter(({ c }) => c.classId === ME && c.look === '').map(({ r }) => { const n = sum(Object.values(r.used)); return Object.entries(r.used).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round((100 * v) / n)}%`).join(', '); })[0]}.`;
  });
  const text = `# The Adventurer beside the other classes

Generated by \`npx tsx sim/adventurer.ts\`. Do not edit. ${runs} runs a party, played by the scripted player in \`sim/geared-run.ts\`, which wears what it is offered and keeps Empower up. Damage and healing are divided by \`numberScale\`. The margin on a clear rate is about ${Math.round(196 * Math.sqrt(0.25 / runs))} points either way. Gear goes to whoever gains most from its plain numbers. "Gets gear first" counts the double bonus too, as a party built round the class would.

${sections.join('\n\n')}

## One hit in the best gear of the wave

Damage to one Bruiser, before \`numberScale\`, with no buffs and an average roll. Green items and passives are left out. Each line wears whatever in band hits hardest with it. Wound counts its bleeding, and Exploit a target with no condition.

${table(['Hit', ...[10, 32, 50, 65, 80, 90].map((w) => `Wave ${w}`)], hitRows(content))}

## A late axe brought from the stash

The Last Argument (STR ${content.items.find((i) => i.id === 'the-last-argument')!.bonuses.str}) on a character whose level is the wave. Share of a boss's maximum HP per hit, no buffs, at the average roll.

${table(['Wave', 'Barbarian Attack', 'Barbarian Rage', 'Adventurer Attack', 'Smash'], axeRows(content))}
`;
  if (runs === FULL && !sets.length && only < 0) writeFileSync(new URL('../docs/tables/adventurer.md', import.meta.url), text);
  console.log(text);
}
