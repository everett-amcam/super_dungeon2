/**
 * Where the save lives. `TextStore` is the part of the browser's `localStorage` that is used, so
 * the page passes `localStorage` and the tests pass `memoryStore()`.
 */
import type { Content } from '../engine/content';
import { isCheckpoint, newGame, type Game } from '../engine/run';
import { decodeSave, encodeSave } from './format';

export interface TextStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export const SAVE_KEY = 'superdungeon-reborn.save';

export function memoryStore(): TextStore {
  const kept = new Map<string, string>();
  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, value); } };
}

/** The saved game, or a new one if nothing is saved. Throws on a save it cannot read, and leaves it in place. */
export function loadGame(content: Content, store: TextStore, key = SAVE_KEY): Game {
  const text = store.getItem(key);
  return text === null ? newGame() : decodeSave(content, text);
}

/** Call after every step. Writes the game if the autosave rule says this is the moment, and says whether it did. */
export function autosave(content: Content, store: TextStore, game: Game, key = SAVE_KEY): boolean {
  if (!isCheckpoint(content, game)) return false;
  store.setItem(key, encodeSave(content, game));
  return true;
}

/** The text of the export file: what is in storage, not anything played since the last autosave. */
export function exportSave(content: Content, store: TextStore, key = SAVE_KEY): string {
  return encodeSave(content, loadGame(content, store, key));
}

/** Replaces the saved game with an export file's. Nothing is written if the file cannot be read. */
export function importSave(content: Content, store: TextStore, text: string, key = SAVE_KEY): Game {
  const game = decodeSave(content, text);
  store.setItem(key, encodeSave(content, game));
  return game;
}
