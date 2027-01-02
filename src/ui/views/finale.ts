/**
 * The tour's closing card: shown once, on leaving the stop that completed the five, over the plane
 * still circling that stop. It says the tour is over, shows the five stops ticked, how far and how
 * long the visitor flew, and offers one thing to do next (write to Richman), with the CV, the plain
 * page and "keep flying" beside it. The tour used to end by not offering a next stop.
 */
import type { AppEvent } from '../../app/contracts';
import { type FlightLogView, worthSaying } from '../../app/flightLog';
import type { SiteContent, StopId } from '../../content/types';
import { ACCENTS } from '../../shared/palette';
import { h, setHidden } from '../dom';
import { formatDuration, formatKm } from '../format';
import { createIcon } from '../icon';

export function createFinaleView(content: SiteContent, order: readonly StopId[], dispatch: (e: AppEvent) => void) {
  const p = content.profile;
  const title = h('h2', { class: 'aw-finale__title', id: 'aw-finale-h', tabindex: -1, text: 'Thanks for flying' });
  const label = h('p', { class: 'aw-finale__label', id: 'aw-finale-d', text: `That's the tour · ${order.length} of ${order.length}` });

  const stops = h('ul', { class: 'aw-finale__stops', 'aria-label': 'Stops seen' });
  order.forEach((id, i) => {
    const stop = content.stops.find((s) => s.id === id);
    if (!stop) return;
    const icon = createIcon('aw-finale__icon');
    icon.set(stop.beacon.icon, stop.beacon.color);
    stops.append(h('li', { style: `--pip:${ACCENTS[stop.beacon.color]};--i:${i}` }, icon.el, h('span', { text: stop.label })));
  });

  const km = h('b');
  const time = h('b');
  const stats = h('p', { class: 'aw-finale__stats', hidden: true }, km, document.createTextNode(' flown · '), time, document.createTextNode(' in the air'));

  // The same links the chat's header carries, so there is one place that says where they lead.
  const link = (kind: string) => p.links.find((l) => l.kind === kind);
  const email = h('a', { class: 'aw-btn aw-btn--primary', href: link('email')?.href ?? `mailto:${p.email}`, text: 'Email me' });
  const cv = link('cv');
  const keep = h('button', { class: 'aw-btn', type: 'button' }, h('span', { text: 'Keep flying' }), h('span', { class: 'aw-kbd', 'aria-hidden': 'true', text: 'Esc' }));
  keep.setAttribute('aria-keyshortcuts', 'Escape');
  keep.addEventListener('click', () => dispatch({ type: 'CLOSE_FINALE' }));
  const acts = h('div', { class: 'aw-finale__acts' }, email);
  if (cv) acts.append(h('a', { class: 'aw-btn', href: cv.href, text: 'Download CV' }));
  acts.append(keep, h('a', { class: 'aw-link aw-finale__page', href: '/page/', text: 'Read it as a page' }));

  const band = h('div', { class: 'aw-finale__band' }, label, title, stops, stats, acts);
  const el = h('div', { class: 'aw-finale', hidden: true, role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'aw-finale-h', 'aria-describedby': 'aw-finale-d' }, band);

  return {
    el,
    /** How far and how long the visitor flew, for the card's line of figures (left out when it is next to nothing). */
    setLog(log: FlightLogView): void {
      const say = worthSaying(log);
      setHidden(stats, !say);
      if (!say) return;
      km.textContent = formatKm(log.metres);
      time.textContent = formatDuration(log.seconds);
    },
    /** Play the entrance from its start (the card is shown once, but a reload in debug may show it again). */
    arrive(): void {
      el.classList.remove('is-on');
      void el.offsetWidth;
      el.classList.add('is-on');
    },
    focusTarget: () => title,
  };
}
