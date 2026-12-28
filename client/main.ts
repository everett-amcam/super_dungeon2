import './style.css';
import { content } from '../data/index';
import type { TextStore } from '../save/store';
import { App } from './app';
import { h } from './dom';

/** Reading `localStorage` can itself throw when a browser blocks it, so it is looked up on every use. */
const store: TextStore = {
  getItem: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
  setItem: (key, value) => localStorage.setItem(key, value),
};
const newSeed = (): string => [...crypto.getRandomValues(new Uint32Array(2))].map((n) => n.toString(36)).join('-');

const root = document.querySelector<HTMLElement>('#app');
if (root) {
  window.addEventListener('error', (e) => {
    if (!document.querySelector('.crash')) document.body.append(h('p.crash', { role: 'alert' }, `Something broke: ${e.message}. Your last action is saved. Reload the page to continue.`));
  });
  new App({ content, root, store, newSeed });
}
