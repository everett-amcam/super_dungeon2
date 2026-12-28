/** Small helpers for building the page. */
type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown>;

/** `h('button.primary', { onclick }, 'Go')`. Props that start with "on" are listeners, `true` sets an empty attribute, and `false` or undefined is left out. */
export function h(spec: string, props: Props = {}, ...children: Child[]): HTMLElement {
  const [tag = 'div', ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value as EventListener);
    else if (key === 'class') el.className = [el.className, String(value)].filter(Boolean).join(' ');
    else if (key === 'style') el.setAttribute('style', String(value));
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  add(el, children);
  return el;
}

function add(el: Element, children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) add(el, child);
    else el.append(child instanceof Node ? child : String(child));
  }
}

/** Only for the drawings in art.ts. Never pass it text from a save. */
export function drawing(svg: string, className = 'art'): HTMLElement {
  const el = h(`span.${className}`, { 'aria-hidden': 'true' });
  el.innerHTML = svg;
  return el;
}

export const button = (label: Child, onclick: () => void, props: Props = {}): HTMLElement => h('button', { type: 'button', onclick, ...props }, label);

export function bar(kind: string, share: number, label?: string): HTMLElement {
  return h(`span.bar.${kind}`, { title: label }, h('span.fill', { style: `width:${Math.max(0, Math.min(1, share)) * 100}%` }));
}

/** Opens a dialog. `body` gets a function that closes it. */
export function openDialog(title: string, body: (close: () => void) => Child[], options: { wide?: boolean } = {}): HTMLDialogElement {
  const dialog = h(options.wide ? 'dialog.window.wide' : 'dialog.window', { 'aria-label': title }) as HTMLDialogElement;
  const close = (): void => { if (dialog.open) dialog.close(); dialog.remove(); };
  dialog.addEventListener('close', () => dialog.remove());
  dialog.append(h('header', {}, h('h2', {}, title), button('×', close, { class: 'close', 'aria-label': 'Close' })));
  add(dialog, body(close));
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector<HTMLElement>('[data-first]')?.focus();
  return dialog;
}

export function confirmDialog(title: string, text: Child[], yes: string, onYes: () => void, danger = false): void {
  openDialog(title, (close) => [
    ...text.map((t) => h('p', {}, t)),
    h('footer', {}, button('Cancel', close, { 'data-first': true }), button(yes, () => { close(); onYes(); }, { class: danger ? 'danger' : 'primary' })),
  ]);
}

export const closeDialogs = (): void => { for (const d of document.querySelectorAll('dialog')) { (d as HTMLDialogElement).close(); d.remove(); } };

/** Arrow keys move between the buttons of the panel that has the focus. */
export function arrowKeys(event: KeyboardEvent): void {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
  if (!step || (event.target as Element | null)?.matches?.('input, select, textarea')) return;
  const scope = document.querySelector('dialog[open]') ?? document.activeElement?.closest('[data-nav]') ?? document.querySelector('[data-nav]');
  const buttons = [...(scope?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
  if (!buttons.length) return;
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
  buttons[at < 0 ? 0 : (at + step + buttons.length) % buttons.length]?.focus();
  event.preventDefault();
}
