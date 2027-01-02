/** Item names in the color of their tier. */
import type { Content } from '../engine/content';
import { itemOf } from '../engine/items';
import { h } from './dom';

export function itemTag(content: Content, id: string, tag = 'span'): HTMLElement {
  const item = itemOf(content, id);
  return h(`${tag}.item.${item.rarity}`, {}, item.name);
}

/** "A, B and C", with each name in its color. */
export const itemTags = (content: Content, ids: readonly string[]): (HTMLElement | string)[] =>
  ids.flatMap((id, i) => [...(i === 0 ? [] : [i === ids.length - 1 ? ' and ' : ', ']), itemTag(content, id)]);
