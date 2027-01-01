/**
 * The title card when a stop is reached: its icon, where it is and what it is called, across the
 * part of the view the panel leaves free, for a couple of seconds, with a row of pips for how much
 * of the tour has been seen. Decoration only: the panel carries the heading that is read out, so
 * the card is hidden from assistive technology and takes no clicks.
 */
import type { ProgressView } from '../../app/contracts';
import type { SiteContent, StopId } from '../../content/types';
import { ACCENTS } from '../../shared/palette';
import { h, setText } from '../dom';
import { createIcon } from '../icon';

/** How long the card is up, ms. Its own animation (ui.css, aw-arrive) fits inside this. */
export const ARRIVAL_CARD_MS = 2700;

export function createArrivalView(content: SiteContent, order: readonly StopId[]) {
  const icon = createIcon('aw-arrive__icon');
  const place = h('p', { class: 'aw-arrive__place' });
  const name = h('p', { class: 'aw-arrive__name' });
  const pitch = h('p', { class: 'aw-arrive__pitch' });
  const pips = h('div', { class: 'aw-arrive__pips' });
  const el = h(
    'div',
    { class: 'aw-arrive', hidden: true, 'aria-hidden': 'true' },
    h('div', { class: 'aw-arrive__band' }, icon.el, h('div', { class: 'aw-arrive__text' }, place, name, pitch), pips),
  );
  let timer = 0;

  return {
    el,
    /** Show the card for a stop. `seen` fills the pips of the stops visited so far. */
    play(stopId: StopId, seen: ProgressView | null): void {
      const stop = content.stops.find((s) => s.id === stopId);
      if (!stop) return;
      el.style.setProperty('--accent', ACCENTS[stop.beacon.color]);
      icon.set(stop.beacon.icon, stop.beacon.color);
      setText(place, stop.place);
      setText(name, stop.label);
      setText(pitch, stop.pitch);
      pips.replaceChildren(
        ...order.map((id) => {
          const other = content.stops.find((s) => s.id === id);
          const pip = h('i', { style: `--pip:${other ? ACCENTS[other.beacon.color] : 'currentColor'}` });
          if (id === stopId) pip.className = 'is-here';
          else if (seen?.visited.has(id)) pip.className = 'is-seen';
          return pip;
        }),
      );
      // Restart the animation if a card is already up (one stop straight after another).
      el.hidden = false;
      el.classList.remove('is-on');
      void el.offsetWidth;
      el.classList.add('is-on');
      clearTimeout(timer);
      timer = window.setTimeout(() => (el.hidden = true), ARRIVAL_CARD_MS);
    },
    cancel(): void {
      clearTimeout(timer);
      el.hidden = true;
    },
  };
}
