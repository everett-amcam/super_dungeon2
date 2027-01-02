/** Plays the page the way a person would: it looks at the game, decides, and says which buttons to press, by selector. */
import type { Content } from '../../engine/content';
import { find } from '../../engine/content';
import { proficiencyOf, slotsFor } from '../../engine/gear';
import { itemOf } from '../../engine/items';
import type { Game } from '../../engine/run';
import { steadyCamp } from '../../sim/camp';
import { steadyPolicy } from '../../sim/policy';
import { GROUP_NAMES } from '../../client/text';

const PRIMARY = '.actions .primary';
export function clicksFor(content: Content, game: Game): string[] {
  const run = game.run!;
  switch (run.phase) {
    case 'battle': {
      const battle = run.battle!, commands = steadyPolicy(content, battle);
      if (!commands.length) return ['.commands .primary'];
      return battle.party.flatMap((m) => {
        const command = commands.find((c) => c.actor === m.id);
        if (!command) return [];
        const { kind, id } = find(content.actions, command.ability);
        return [...(GROUP_NAMES[kind] ? [`[data-group="${kind}"]`] : []), `[data-ability="${id}"]`, ...(command.target ? [`[data-target="${command.target}"]`] : [])];
      });
    }
    case 'reward': {
      const offer = run.offers[0]!;
      if (offer.kind === 'consumable') {
        const bossNext = run.wave % content.waves.wavesPerWorld === content.waves.wavesPerWorld - 1;
        return [`[data-option="${steadyCamp(content, run.party, { offered: offer.options, tents: run.tents, bossNext }).consumable!}"]`];
      }
      // Wear it if someone has room, or keep it, or leave it when the stash is full.
      for (const id of offer.options) for (const m of run.party) {
        const item = itemOf(content, id), slot = slotsFor(item, proficiencyOf(content, m.classId))[0];
        if (slot && run.equipment[m.id]![slot] === null && !(item.slot === 'mainHand' && item.twoHanded && run.equipment[m.id]!.offHand)) return [`[data-option="${id}"] [data-equip="${m.id}/${slot}"]`];
      }
      return game.stash.length < content.run.stash.slots ? [`[data-option="${offer.options[0]!}"] [data-stash]`] : ['.actions button', 'dialog .primary'];
    }
    case 'camp': {
      const tent = !run.tentPitched && steadyCamp(content, run.party, { offered: [], tents: run.tents, bossNext: (run.wave + 1) % content.waves.wavesPerWorld === 0 }).tent;
      return [tent ? '.actions .big:not(.primary)' : PRIMARY];
    }
    case 'victory': return [PRIMARY, 'dialog .danger'];
    default: return [PRIMARY];
  }
}
