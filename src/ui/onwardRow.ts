/**
 * The row under a briefing or the chat that leads on to the next stop: one button that flies
 * there, and beside it one that jumps there through the rings for a visitor who would sooner not
 * wait for the flight.
 */
import { h } from './dom';

export interface Onward {
  label: string;
  /** The stop's name, for the jump button's spoken label. */
  to: string;
  run: () => void;
  jump: () => void;
}

export function createOnwardRow(cls: string, keys: { go?: string; jump?: string } = {}) {
  const go = h('button', { class: 'aw-btn aw-onward__go', type: 'button' });
  const jump = h('button', { class: 'aw-btn aw-onward__jump', type: 'button' });
  const el = h('div', { class: `aw-onward ${cls}`, hidden: true }, go, jump);
  let current: Onward | null = null;
  go.addEventListener('click', () => current?.run());
  jump.addEventListener('click', () => current?.jump());
  const kbd = (k?: string) => (k ? [h('span', { class: 'aw-kbd', text: k })] : []);

  return {
    el,
    /** Show the row for this destination, or hide it with null. */
    set(a: Onward | null): void {
      current = a;
      el.hidden = !a;
      if (!a) return;
      go.replaceChildren(h('span', { text: a.label }), ...kbd(keys.go));
      jump.replaceChildren(h('span', { text: 'Jump' }), ...kbd(keys.jump));
      jump.setAttribute('aria-label', `Jump to ${a.to}: skip the flight`);
    },
  };
}
