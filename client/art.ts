/** Placeholder art: simple shapes, coloured from art.json. Phases 6 and 7 replace all of it. */
import art from './art.json' with { type: 'json' };

type Named<T> = Record<string, T>;
const classes: Named<{ title: string; hat: string; weapon: string }> = art.classes;
const enemies: Named<{ shape: string; color: string; accent: string }> = art.enemies;
const worlds: Named<{ sky: string; horizon: string; ground: string }> = art.worlds;
const forms: Named<string> = art.forms;
const characters: Named<string> = art.characters;

const OUT = 'stroke="#15121c" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"';
const svg = (box: string, inside: string): string => `<svg viewBox="${box}" xmlns="http://www.w3.org/2000/svg"><g ${OUT}>${inside}</g></svg>`;
const eye = (x: number, y: number, r = 2.2, fill = '#15121c'): string => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="none"/>`;

const HATS: Named<string> = {
  horns: '<path d="M18 22q0-14 14-14t14 14z" fill="#8d8f99"/><path d="M19 17q-9-1-9-11q6 6 12 5zM45 17q9-1 9-11q-6 6-12 5z" fill="#f0e6d0"/>',
  witch: '<path d="M12 22h40l-10-4L36 0l-10 18z" fill="#4b3a78"/><path d="M26 17h13" stroke="#f0d060" stroke-width="3"/>',
  mitre: '<path d="M20 21V9L32-1l12 10v12z" fill="#f4f0e4"/><path d="M32 4v14M27 10h10" stroke="#d0a030" stroke-width="3"/>',
  wings: '<path d="M18 22q0-14 14-14t14 14z" fill="#c9d3e0"/><path d="M18 18Q8 14 8 2q8 6 12 11zM46 18q10-4 10-16q-8 6-12 11z" fill="#fff"/>',
  mask: '<path d="M17 24q-1-17 15-17t15 17v3H17z" fill="#33364a"/><path d="M46 14l11-5-4 9z" fill="#33364a"/><path d="M19 23h26v5H19z" fill="#f3cfa8"/>',
  antlers: '<path d="M22 14L16 3M19 8l-8-1M42 14l6-11M45 8l8-1" stroke="#8a6238" stroke-width="4" fill="none"/><path d="M18 21q2-12 14-12t14 12z" fill="#7a5638"/>',
  headband: '<path d="M18 18q2-11 14-11t14 11z" fill="#3c2a20"/><path d="M17 17h30v5H17z" fill="#f4f0e4"/><path d="M46 19l10 2-8 4z" fill="#f4f0e4"/>',
  leaves: '<path d="M17 23q-2-15 15-16t15 16l-6-6-4 5-5-6-5 6-4-5z" fill="#5a9a4a"/><path d="M32 8q-2-7 5-9q2 6-5 9z" fill="#8fd070"/>',
  bandana: '<path d="M17 21q1-15 15-15t15 15z" fill="#a8743a"/><path d="M16 18q16-6 32 0v5q-16-6-32 0z" fill="#e8dcc0"/><path d="M47 20l10 1-7 3 4 5-8-5z" fill="#e8dcc0"/>',
  helm: '<path d="M16 33V20Q16 6 32 6t16 14v13H36V23h-8v10z" fill="#d4dae4"/><path d="M32 6q-1-7 9-7q-1 6-9 7z" fill="#e0b040"/>',
};
const WEAPONS: Named<string> = {
  axe: '<path d="M10 66L10 26" stroke-width="4" stroke="#7a5230"/><path d="M10 26q-11 1-9 16q5-3 9-3z" fill="#c4ccd8"/>',
  staff: '<path d="M10 70V28" stroke-width="4" stroke="#7a5230"/><circle cx="10" cy="24" r="6" fill="#c06af0"/>',
  mace: '<path d="M10 64V34" stroke-width="4" stroke="#b08a3a"/><circle cx="10" cy="30" r="6.5" fill="#f0d880"/>',
  spear: '<path d="M10 72V22" stroke-width="3.5" stroke="#8a6238"/><path d="M10 8l5 14H5z" fill="#dfe6f0"/>',
  dagger: '<path d="M14 54L2 42" stroke-width="4" stroke="#dfe6f0"/><path d="M12 47l-5 6" stroke-width="3"/>',
  totem: '<path d="M10 70V30" stroke-width="5" stroke="#7a5638"/><path d="M4 20h12v14H4z" fill="#c0693a"/><circle cx="10" cy="27" r="3" fill="#6ad0e0"/>',
  fists: '<circle cx="9" cy="48" r="6" fill="#f4f0e4"/>',
  claws: '<path d="M14 48l-10-6M14 51L3 50M14 54L5 58" stroke-width="2.5" stroke="#f4f0e4"/>',
  pan: '<path d="M12 62V40" stroke-width="4.5" stroke="#7a5230"/><circle cx="12" cy="31" r="10" fill="#4a4e5c"/><circle cx="12" cy="31" r="6.5" fill="#6b7080" stroke="none"/>',
  shield: '<path d="M1 38l11-4 11 4v11q0 9-11 13Q1 58 1 49z" fill="#d4dae4"/><path d="M12 40v15M6 46h12" stroke="#d0a030" stroke-width="3"/>',
};

const SHAPES: Named<(c: string, a: string) => string> = {
  beast: (c, a) => `<path d="M14 52Q2 44 3 28" fill="none" stroke="${a}" stroke-width="4"/><path d="M12 52q4-20 28-18l8-8 3 8q12 4 13 12l-12 6-4 8H18z" fill="${c}"/><path d="M20 58v8M30 60v7M42 60v7" stroke-width="5" stroke="${c}"/>${eye(54, 42, 2.5, a)}`,
  worm: (c, a) => `<path d="M8 66q-4-18 12-18q14 0 12-16q-2-20 16-22q16 0 15 14q-1 9-11 9q-2 0-2 12q0 24-26 23z" fill="${c}"/><path d="M46 14l12 10M48 26l12-6" stroke="${a}" stroke-width="3"/><path d="M14 56q6-3 12 0M34 42q6 0 12 3" fill="none" stroke="${a}" stroke-width="3"/>`,
  brute: (c, a) => `<path d="M14 68l4-28q14-10 28 0l4 28z" fill="${a}"/><circle cx="33" cy="26" r="14" fill="${c}"/><path d="M20 22L9 16l9 12M46 22l11-6-9 12" fill="${c}"/><path d="M46 46l12 4" stroke="${c}" stroke-width="7"/><path d="M58 62V28l6-6" stroke="#8a6238" stroke-width="5" fill="none"/>${eye(33, 25)}${eye(41, 25)}<path d="M31 33h10" />`,
  robe: (c, a) => `<path d="M10 70q4-34 22-52q18 18 22 52z" fill="${c}"/><path d="M21 34q2-16 11-18q10 2 12 18q-11 8-23 0z" fill="#1c1826"/>${eye(31, 31, 2.6, a)}${eye(39, 31, 2.6, a)}<path d="M58 70V26" stroke="#8a6238" stroke-width="4"/><circle cx="58" cy="21" r="6" fill="${a}"/>`,
  mummy: (c, a) => `<path d="M18 70V40q0-6 6-7h18q6 1 6 7v30h-9V54h-6v16z" fill="${c}"/><circle cx="33" cy="21" r="13" fill="${c}"/><path d="M21 16l24 5M21 24l24-6M19 44l28 6M19 54l28-6M46 42l14-6" stroke-width="2"/><path d="M46 42l15-5" stroke="${c}" stroke-width="7"/>${eye(38, 21, 3, a)}`,
  skeleton: (c, a) => `<circle cx="34" cy="18" r="12" fill="${c}"/><path d="M27 28h13v6H27z" fill="${c}"/>${eye(33, 18, 3)}${eye(42, 18, 3)}<path d="M33 34v20M23 40h21M25 46h17M33 54l-8 15M33 54l8 15M44 40l12 6" stroke="${c}" stroke-width="4" fill="none"/><path d="M56 46V22" stroke="${a}" stroke-width="4"/>`,
  blob: (c, a) => `<path d="M4 68q-2-20 12-24Q18 20 36 22q16 2 16 20q14 4 10 26z" fill="${c}"/>${eye(34, 36, 5, a)}${eye(48, 48, 4, a)}${eye(22, 52, 3.5, a)}${eye(35, 36)}${eye(49, 48, 1.8)}${eye(23, 52, 1.6)}<path d="M30 56q8 6 16 0" fill="none"/>`,
  ghost: (c, a) => `<path d="M12 66q-2-54 22-56q24 2 20 54l-7-6-6 8-7-7-7 8-7-7z" fill="${c}" opacity=".9"/>${eye(33, 28, 3.4, a)}${eye(45, 28, 3.4, a)}<ellipse cx="39" cy="39" rx="4" ry="6" fill="#15121c"/><path d="M48 44l14-4M48 50l14 2" stroke="${c}" stroke-width="5"/>`,
  saurian: (c, a) => `<path d="M2 56q14-2 20-18q6-12 16-14l2-14q18-2 24 10l-2 7H48q2 18-8 26l2 14h-9l-3-11-7 11h-9l5-16q-9 7-17 5z" fill="${c}"/><path d="M24 34l-6-6M29 27l-4-8M37 20l-4-8" stroke="${a}" stroke-width="4"/>${eye(52, 16, 2.6, a)}<path d="M48 40l8 3" stroke-width="3"/>`,
  serpent: (c, a) => `<path d="M6 68q-4-14 14-14h22q8 0 6-7l-14-12q-10-24 14-26q18 2 16 16q-4 6-14 5q14 12 12 24q-2 14-18 14z" fill="${c}"/><path d="M36 24q-6-4-6-10M20 60h20" stroke="${a}" stroke-width="4" fill="none"/>${eye(52, 18, 2.8, a)}<path d="M62 26l5 3" stroke="#d03a4a" stroke-width="2.5"/>`,
  bug: (c, a) => `<path d="M26 34Q4 20 6 4q20 4 26 24zM36 30q2-22 22-26q2 18-16 30z" fill="${a}" opacity=".8"/><ellipse cx="33" cy="46" rx="13" ry="17" fill="${c}"/><circle cx="43" cy="28" r="9" fill="${c}"/><path d="M21 44H8M22 54L10 62M45 44l14 4M43 56l12 10" stroke-width="3.5"/>${eye(47, 27, 2.6)}`,
  elder: (c, a) => `<path d="M20 66q-6-20 2-36h22q8 16 2 36z" fill="${c}"/><path d="M33 30L18 6M33 30L33 2M33 30L50 6M33 30L58 18M33 30L8 18" stroke="${a}" stroke-width="6"/><path d="M22 64l-10 8M33 66v6M44 64l10 8M20 46H6M46 46h14" stroke="${c}" stroke-width="5"/>${eye(18, 6, 2)}${eye(50, 6, 2)}${eye(33, 4, 2)}`,
  king: (c, a) => `<path d="M8 72q2-40 25-56q23 16 25 56l-8-5-8 5-9-5-9 5-8-5z" fill="${c}"/><path d="M22 34q2-15 11-16q10 1 12 16q-12 9-23 0z" fill="#0e0b16"/>${eye(31, 31, 2.4, a)}${eye(39, 31, 2.4, a)}<path d="M20 16l2-13 6 7 5-10 5 10 6-7 2 13z" fill="${a}"/><path d="M16 60q10-12 6-22M50 60q-10-12-6-22" fill="none" stroke-width="1.5"/>`,
  bear: (c, a) => `<path d="M8 68q-4-34 22-34h16q16 4 12 34h-9l-3-12H24l-3 12z" fill="${c}"/><circle cx="18" cy="28" r="14" fill="${c}"/><circle cx="8" cy="16" r="5" fill="${c}"/><circle cx="28" cy="16" r="5" fill="${c}"/><ellipse cx="13" cy="33" rx="6" ry="5" fill="${a}"/>${eye(12, 25)}${eye(22, 25)}`,
  unicorn: (c, a) => `<path d="M16 68V44L10 34q-6 2-8-3l12-15q8-5 15 3l3 14h18q12 4 10 35h-7l-4-18H26l-2 18z" fill="${a}"/><path d="M15 15L6-2l14 13z" fill="#f0d060"/><path d="M27 14q12 6 9 20l-7-3z" fill="${c}"/><path d="M58 38q10 6 6 22" stroke="${c}" stroke-width="5" fill="none"/>${eye(15, 25)}`,
  phoenix: (c, a) => `<path d="M30 40Q8 30 2 4q24 4 32 22Q44 6 64 4q-4 28-26 36l12 26-16-10-14 12z" fill="${c}"/><path d="M28 34q-8-14 4-20q12 4 8 20q-6 8-12 0z" fill="${a}"/><path d="M27 22l-9 3 9 4z" fill="#f0a030"/>${eye(31, 22)}`,
};

export const colorOf = (character: string): string => characters[character] ?? '#999';
export const titleOf = (classId: string): string => classes[classId]?.title ?? '';
export const hasArt = { class: (id: string) => { const c = classes[id]; return !!c && c.hat in HATS && c.weapon in WEAPONS; }, enemy: (id: string) => (enemies[id]?.shape ?? '') in SHAPES, form: (id: string) => (forms[id] ?? '') in SHAPES, world: (id: string) => id in worlds };

/** A character in a class, facing left. In a form, the animal in the character's colour. */
export function heroArt(character: string, classId: string, form?: string): string {
  const color = colorOf(character);
  const animal = form === undefined ? undefined : SHAPES[forms[form] ?? ''];
  // Shapes shared with enemies face right, so they are turned round for the party.
  if (animal) return svg('-2 -6 72 80', form !== undefined && forms[form] === 'serpent' ? `<g transform="matrix(-1 0 0 1 66 0)">${animal(color, '#f4f0e4')}</g>` : animal(color, '#f4f0e4'));
  const look = classes[classId];
  return svg('-2 -6 68 80', `<path d="M24 60v10M40 60v10" stroke-width="7" stroke="#3a3348"/><path d="M18 62l4-25q10-6 20 0l4 25q-14 6-28 0z" fill="${color}"/><path d="M22 42l-9 7M42 42l7 9" stroke="#f3cfa8" stroke-width="6"/><circle cx="32" cy="24" r="14" fill="#f3cfa8"/>${eye(25, 26)}${eye(34, 26)}${HATS[look?.hat ?? ''] ?? ''}${WEAPONS[look?.weapon ?? ''] ?? ''}`);
}

/** An enemy, facing right. */
export function enemyArt(enemyId: string, elite = false): string {
  const look = enemies[enemyId] ?? { shape: 'blob', color: '#888', accent: '#fff' };
  if (look.shape === 'dragon') return svg('-4 -4 128 108', dragon(look.color, look.accent));
  const shape = (SHAPES[look.shape] ?? SHAPES['blob'])!(look.color, look.accent);
  return svg('-2 -10 72 84', shape + (elite ? '<path d="M24-1l-2-8 6 4 5-6 5 6 6-4-2 8z" fill="#f0c83c" stroke-width="1.5"/>' : ''));
}

function dragon(c: string, a: string): string {
  return `<path d="M52 44Q40 6 4 2q8 16 4 26q12-2 12 12q12-4 18 12z" fill="${a}"/><path d="M8 94q-10-18 12-30q20-14 44-10q6-20 14-34l-4-14 12 8q24-6 32 14l-4 8-20 2q0 26-10 36l4 14H76l-4-10H44l-2 10H30l2-12q-10-4-12 4q-2 8-12 4z" fill="${c}"/><path d="M62 50Q58 14 26-2q4 16-2 24q14 2 12 14q12 0 16 16z" fill="${a}"/><path d="M70 56q14 14 22-18" fill="none" stroke="${a}" stroke-width="4"/>${eye(98, 22, 3.4, '#ffe14d')}${eye(99, 22, 1.4)}<path d="M112 36l-3 5-3-4-3 4-3-3" fill="#fff" stroke-width="1.5"/>`;
}

SHAPES['dragon'] = dragon;

export function worldStyle(worldId: string): string {
  const w = worlds[worldId] ?? { sky: '#333', horizon: '#666', ground: '#444' };
  return `--sky:${w.sky};--horizon:${w.horizon};--ground:${w.ground}`;
}
