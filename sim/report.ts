/**
 * The simulator: plays seeded runs for every reference party and reports clear rates, hits to kill
 * and damage as a share of HP against the targets in data/targets.json.
 *   npm run sim                      2,000 runs a party, and rewrite docs/tables/simulation.md
 *   npm run sim -- --runs 300        a quick look: prints the summary and writes nothing
 *   npm run sim -- --set combat.bossBreathMaxHpShare=0.2    try a value without editing a data file
 *   npm run sim -- --between full-restore | nothing         the two extremes, for comparison
 *   npm run sim -- --party paladin,monk,shaman,bishop       one party instead of the reference list
 *   npm run sim -- --check           fail if simulation.md was made from other data or code
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { byId, content as real } from '../data/index';
import type { Content } from '../engine/content';
import { emptyTally, mergeTally, tallyRun, tallyWave, type Tally } from './collect';
import { steadyPolicy } from './policy';
import { playRun, type RunOptions } from './run';

const FULL_RUNS = 2000;
const args = process.argv.slice(2);
const option = (name: string): string | undefined => { const i = args.indexOf(`--${name}`); return i < 0 ? undefined : args[i + 1]; };
const options = (name: string): string[] => args.flatMap((a, i) => (a === `--${name}` && args[i + 1] !== undefined ? [args[i + 1] as string] : []));

/** `combat.bossBreathMaxHpShare=0.2`, or a JSON value after the equals sign. */
function withChanges(sets: string[]): Content {
  const c = structuredClone(real);
  for (const set of sets) {
    const [path, raw] = [set.slice(0, set.indexOf('=')), set.slice(set.indexOf('=') + 1)];
    const steps = path.split('.'), last = steps.pop() as string;
    let at: Record<string, unknown> = c as unknown as Record<string, unknown>;
    for (const step of steps) at = (Array.isArray(at) && !/^\d+$/.test(step) ? (at as { id: string }[]).find((e) => e.id === step) : at[step]) as Record<string, unknown>;
    if (at === undefined || !(last in at)) throw new Error(`Nothing at ${path}`);
    at[last] = JSON.parse(raw);
  }
  return c;
}

interface Job { classIds: string[]; from: number; to: number; between: RunOptions['between']; sets: string[] }

function work(job: Job): Tally {
  const content = withChanges(job.sets);
  const tally = emptyTally(content.waves.worlds.length * content.waves.wavesPerWorld);
  for (let i = job.from; i < job.to; i++) {
    tallyRun(tally, playRun(content, { classIds: job.classIds, seed: `sim-${i}`, policy: steadyPolicy, between: job.between, observe: (start, events) => tallyWave(content, tally, start, events) }));
  }
  return tally;
}

const self = fileURLToPath(import.meta.url);
const inChild = (job: Job): Promise<Tally> => new Promise((resolve, reject) => {
  execFile(process.execPath, [...process.execArgv, self, '--worker', JSON.stringify(job)], { maxBuffer: 1 << 28 }, (error, stdout) => (error ? reject(error) : resolve(JSON.parse(stdout) as Tally)));
});

/** Everything a result depends on: the data, the engine and the scripted player. */
function fingerprint(): string {
  const hash = createHash('sha256');
  const root = new URL('../', import.meta.url);
  for (const dir of ['data', 'engine', 'sim']) for (const name of readdirSync(new URL(`${dir}/`, root)).sort()) {
    if (!/\.(json|ts)$/.test(name) || (dir === 'sim' && !['camp.ts', 'collect.ts', 'policy.ts', 'report.ts', 'run.ts'].includes(name))) continue;
    hash.update(`${dir}/${name}\n`).update(readFileSync(new URL(`${dir}/${name}`, root)));
  }
  return hash.digest('hex').slice(0, 16);
}

// --- Writing it up ---

const table = (head: string[], rows: (string | number)[][]): string => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
const pct = (n: number): string => `${Math.round(n * 100)}%`;
const one = (n: number): string => n.toFixed(1);

function writeUp(content: Content, parties: string[][], tallies: Tally[], between: string, stamp: string): { text: string; summary: string; pass: boolean } {
  const { waves, targets } = content, per = waves.wavesPerWorld, worlds = waves.worlds, last = per * worlds.length;
  const name = (ids: string[]): string => ids.map((id) => byId(content.classes, id).name).join(', ');
  const worldHead = worlds.map((w, i) => `${i + 1}. ${w.name}`);
  const reached = (t: Tally, wave: number): number => t.cleared.slice(wave).reduce((a, b) => a + b, 0);
  const { fullRun, worldMin, lastWorldMin } = targets.clearRate;
  const floor = (w: number): number => (w === worlds.length - 1 ? lastWorldMin : worldMin);
  let pass = true;

  const clearRows = tallies.map((t, p) => {
    const full = reached(t, last) / t.runs, margin = 1.96 * Math.sqrt((full * (1 - full)) / t.runs);
    const perWorld = worlds.map((_, w) => { const into = reached(t, w * per); return into ? reached(t, (w + 1) * per) / into : NaN; });
    const wall = perWorld.some((n, w) => n < floor(w));
    const ok = full >= fullRun.min && full <= fullRun.max && !wall;
    pass &&= ok;
    return [name(parties[p]!), ...perWorld.map((n, w) => (Number.isNaN(n) ? '-' : n < floor(w) ? `**${pct(n)}**` : pct(n))), `${pct(full)} ±${Math.max(1, Math.round(margin * 100))}`, full < fullRun.min ? 'Too hard' : full > fullRun.max ? 'Too easy' : wall ? 'A world is a wall' : 'Inside'];
  });

  const ends = tallies.map((t, p) => {
    const lost = t.cleared.map((n, cleared) => ({ wave: cleared + 1, n })).filter((e) => e.wave <= last && e.n > 0).sort((a, b) => b.n - a.n).slice(0, 5);
    return [name(parties[p]!), lost.map((e) => `${e.wave} (${pct(e.n / t.runs)})`).join(', ') || '-'];
  });

  const grid = (t: Tally): string => table(['Wave', 'Enemies', ...worldHead], Array.from({ length: per }, (_, i) => [
    i + 1, waves.compositions[i] ?? 'Boss',
    ...worlds.map((_, w) => { const at = t.waves[w * per + i]!; return at.entered ? `${one(at.rounds / at.entered)} / ${pct(at.damageShare / at.entered)} / ${pct(at.hpStart / at.entered)} / ${pct(1 - at.won / at.entered)}` : '-'; }),
  ]));

  const all = tallies.reduce((sum, t) => mergeTally(sum, t), emptyTally(last));
  const kinds = [...content.archetypes.map((a) => a.id), ...content.elite.baseArchetypes.map((b) => `elite-${b}`)];
  const label = (kind: string): string => (kind.startsWith('elite-') ? `Elite ${byId(content.archetypes, kind.slice(6)).name}` : byId(content.archetypes, kind).name);
  const killRows = kinds.map((kind) => [label(kind), ...worlds.map((_, w) => {
    const k = all.kills[`${w}|${kind}`], goal = (targets.partyHitsToKill as Record<string, number[]>)[kind]?.[w];
    return k ? `${one(k.hits / k.count)}${goal === undefined ? '' : ` (${goal})`}` : '-';
  })]);

  const attacks = [...new Set(Object.keys(all.enemyHits).map((k) => k.split('|').slice(1, 3).join('|')))].sort((a, b) => kinds.indexOf(a.split('|')[0]!) - kinds.indexOf(b.split('|')[0]!) || a.localeCompare(b));
  const attackName: Record<string, string> = { attack: 'basic', 'heavy-hit': 'heavy hit', orison: 'orison', breath: 'breath', support: 'spell' };
  const hitRows = (group: 'tank' | 'caster') => attacks.flatMap((key) => {
    const [kind, attack] = key.split('|') as [string, string];
    const band = targets.enemyHitShare.find((t) => t.archetype === kind && (t.attack === 'basic' ? 'attack' : t.attack) === attack)?.[group];
    const cells = worlds.map((_, w) => { const h = all.enemyHits[`${w}|${key}|${group}`]; return h && h.count >= 20 ? h.share / h.count : undefined; });
    if (cells.every((c) => c === undefined)) return [];
    return [[`${label(kind)} ${attackName[attack] ?? attack}`, band ? `${pct(band.min)}-${pct(band.max)}` : '-', ...cells.map((c) => (c === undefined ? '-' : band && (c < band.min || c > band.max) ? `**${pct(c)}**` : pct(c)))]];
  });

  const camp = tallies.map((t, p) => {
    const used = Object.entries(t.consumables), total = used.reduce((s, [, n]) => s + n, 0);
    const mix = content.run.consumables.map((c) => `${c.name} ${pct((t.consumables[c.id] ?? 0) / Math.max(1, total))}`).join(', ');
    const boss = worlds.map((_, w) => { const at = t.waves[(w + 1) * per - 1]!; return at.entered ? `${pct(at.hpStart / at.entered)} / ${pct(at.mpStart / at.entered)}` : '-'; });
    return [name(parties[p]!), mix, ...boss];
  });

  const summary = [
    table(['Party', ...worldHead, 'All waves', 'Against target'], clearRows),
    '', table(['Party', 'Most runs end at wave (share of all runs)'], ends),
  ].join('\n');

  const text = `# What the simulator shows

Generated by \`npm run sim\`. Do not edit. Made from data and code with fingerprint \`${stamp}\`.

${tallies[0]?.runs ?? 0} seeded runs for each party, played by the scripted player in \`sim/policy.ts\` and \`sim/camp.ts\`. Between waves: ${between === 'run-rules' ? 'the run rules in `data/run.json`. A consumable after every wave that offers one, a Tent when the player pitches it, and the Tavern after each boss. No gear, so these numbers are a floor' : between}. Targets are in \`data/targets.json\`.

## Clear rates

The share of parties entering each world that clear it, then the share of all runs that clear every wave, with its 95% margin. Target: ${pct(fullRun.min)} to ${pct(fullRun.max)} of runs clear every wave, and no world stops more than ${pct(1 - worldMin)} of the parties that enter it, or ${pct(1 - lastWorldMin)} for the last world. Worlds below that are in bold.

${table(['Party', ...worldHead, 'All waves', 'Against target'], clearRows)}

**Phase 3 exit test: ${pass ? 'met' : 'not met'}.**

## Where runs end

${table(['Party', 'Most runs end at wave (share of all runs)'], ends)}

## Hits to kill, as played

Party hits of any kind that landed on each enemy that died, averaged over all parties. The target in brackets counts plain Barbarian attacks, so spells, Specials, buffs and weaker attackers all move the real figure away from it.

${table(['Enemy', ...worldHead], killRows)}

## What one enemy hit costs, as played

Average share of the target's maximum HP, over all parties. It includes everything that was in force: Protection, Guard, Challenge, Rage, forms and stat drops. Shares outside the target band are in bold.

On a tank (${targets.tanks.map((id) => byId(content.classes, id).name).join(', ')}):

${table(['Enemy hit', 'Target', ...worldHead], hitRows('tank'))}

On a caster (${targets.casters.map((id) => byId(content.classes, id).name).join(', ')}):

${table(['Enemy hit', 'Target', ...worldHead], hitRows('caster'))}

## Recovery

The consumables the player picked, and the party's average HP / MP walking into each boss.

${table(['Party', 'Consumables picked', ...worldHead], camp)}

## Every wave

Rounds / damage taken as a share of the party's total maximum HP / HP share walking in / share of the parties entering the wave that lost there.

${tallies.map((t, p) => `### ${name(parties[p]!)}\n\n${grid(t)}`).join('\n\n')}
`;
  return { text, summary, pass };
}

// --- Entry ---

const out = new URL('../docs/tables/simulation.md', import.meta.url);
const workerJob = option('worker');
if (workerJob !== undefined) {
  process.stdout.write(JSON.stringify(work(JSON.parse(workerJob) as Job)));
} else if (args.includes('--check')) {
  let current = '';
  try { current = readFileSync(out, 'utf8'); } catch { /* missing counts as out of date */ }
  if (current.includes(`fingerprint \`${fingerprint()}\``)) console.log('docs/tables/simulation.md is up to date');
  else { console.error('docs/tables/simulation.md was made from other data or code. Run "npm run sim".'); process.exitCode = 1; }
} else {
  const sets = options('set'), custom = options('party').map((p) => p.split(','));
  const between = (option('between') ?? 'run-rules') as RunOptions['between'];
  const content = withChanges(sets);
  const parties = custom.length ? custom : content.targets.referenceParties;
  const runs = Number(option('runs') ?? FULL_RUNS);
  const official = runs === FULL_RUNS && sets.length === 0 && custom.length === 0 && between === 'run-rules';
  const chunk = Math.ceil(runs / Math.max(1, Math.floor(availableParallelism() / 2)));
  const jobs: { party: number; job: Job }[] = [];
  parties.forEach((classIds, party) => { for (let from = 0; from < runs; from += chunk) jobs.push({ party, job: { classIds, from, to: Math.min(runs, from + chunk), between, sets } }); });
  const tallies = parties.map(() => emptyTally(content.waves.worlds.length * content.waves.wavesPerWorld));
  let next = 0;
  const lane = async (): Promise<void> => { for (let j = jobs[next++]; j; j = jobs[next++]) mergeTally(tallies[j.party]!, await inChild(j.job)); };
  await Promise.all(Array.from({ length: availableParallelism() }, lane));
  const { text, summary } = writeUp(content, parties, tallies, between, fingerprint());
  if (official) { writeFileSync(out, text); console.log('Wrote docs/tables/simulation.md'); }
  else if (args.includes('--full')) console.log(text);
  console.log(`\n${runs} runs a party, between waves: ${between}${sets.length ? `, with ${sets.join(', ')}` : ''}\n\n${summary}`);
}
