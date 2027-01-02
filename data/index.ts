import type { z } from 'zod';
import abilitiesJson from './abilities.json' with { type: 'json' };
import classesJson from './classes.json' with { type: 'json' };
import combatJson from './combat.json' with { type: 'json' };
import enemiesJson from './enemies.json' with { type: 'json' };
import itemsJson from './items.json' with { type: 'json' };
import proficienciesJson from './proficiencies.json' with { type: 'json' };
import runJson from './run.json' with { type: 'json' };
import targetsJson from './targets.json' with { type: 'json' };
import wavesJson from './waves.json' with { type: 'json' };
import * as schema from './schema';

function check<T extends z.ZodType>(name: string, type: T, json: unknown): z.infer<T> {
  const result = type.safeParse(json);
  if (result.success) return result.data;
  const lines = result.error.issues.map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`);
  throw new Error(`data/${name}.json does not match its schema:\n${lines.join('\n')}`);
}

const abilities = check('abilities', schema.abilitiesFile, abilitiesJson);
const classes = check('classes', schema.classesFile, classesJson);
const enemies = check('enemies', schema.enemiesFile, enemiesJson);
const items = check('items', schema.itemsFile, itemsJson);

/** All game data, checked against its schema when first imported. */
export const content = {
  abilities: abilities.abilities,
  commands: abilities.commands,
  specials: abilities.specials,
  skills: abilities.skills,
  /** Which gear grants which Skill. */
  gearSkills: abilities.gearSkills,
  forms: abilities.forms,
  /** Everything an actor can do, whichever list it comes from. */
  actions: [...abilities.commands, ...abilities.abilities, ...abilities.specials, ...abilities.skills, ...abilities.formMoves],
  classes: classes.classes,
  combat: check('combat', schema.combatRules, combatJson),
  archetypes: enemies.archetypes,
  elite: enemies.elite,
  support: enemies.support,
  enemies: enemies.enemies,
  waves: check('waves', schema.wavesFile, wavesJson),
  run: check('run', schema.runFile, runJson),
  targets: check('targets', schema.targetsFile, targetsJson),
  proficiency: check('proficiencies', schema.proficiencyFile, proficienciesJson),
  items: items.items,
  itemBudget: items.budget,
  greens: items.greens,
  aspects: items.aspects,
  itemDrops: items.drops,
  retiredItems: items.retired,
};
export type Content = typeof content;

/** The raw files, for checks that need the provisional markers. */
export const rawFiles = { abilitiesJson, classesJson, combatJson, enemiesJson, itemsJson, proficienciesJson, runJson, targetsJson, wavesJson };

export function byId<T extends { id: string }>(list: readonly T[], wanted: string): T {
  const found = list.find((entry) => entry.id === wanted);
  if (!found) throw new Error(`No entry with id "${wanted}"`);
  return found;
}
