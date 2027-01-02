/** The briefing dialog: docked right on desktop, a bottom sheet on mobile (CSS). */
import type { AppEvent } from '../../app/contracts';
import type { SiteContent } from '../../content/types';
import { blocksHtml } from '../../content/renderHtml';
import { ACCENTS } from '../../shared/palette';
import { h, setText } from '../dom';
import { stopHash } from '../format';
import { createIcon } from '../icon';
import { type Onward, createOnwardRow } from '../onwardRow';

export function createBriefingView(content: SiteContent, dispatch: (e: AppEvent) => void) {
  const icon = createIcon('aw-briefing__icon');
  const kicker = h('p', { class: 'aw-briefing__kicker' });
  const x = h('button', { class: 'aw-btn aw-briefing__x', type: 'button', 'aria-label': 'Close briefing', text: '×' });
  x.addEventListener('click', () => dispatch({ type: 'CLOSE_BRIEFING' }));
  // The address bar already points at this page (app.ts keeps it in step), so sharing is one copy away.
  const copy = h('button', { class: 'aw-btn aw-briefing__copy', type: 'button', text: 'Copy link' });
  let copyTimer = 0;
  const copied = (text: string) => {
    copy.textContent = text;
    setText(status, text);
    clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => (copy.textContent = 'Copy link'), 2200);
  };
  copy.addEventListener('click', () => {
    const done = navigator.clipboard?.writeText(location.href);
    if (!done) return copied('Copy it from the address bar');
    done.then(
      () => copied('Link copied'),
      () => copied('Copy it from the address bar'),
    );
  });
  const title = h('h2', { class: 'aw-briefing__title', id: 'aw-briefing-h', tabindex: -1 });
  const sub = h('p', { class: 'aw-briefing__sub' });
  const period = h('p', { class: 'aw-briefing__period' });
  // The page's headline figures, large: the same ones the read-as-page view leads with.
  const stats = h('dl', { class: 'aw-briefing__stats', hidden: true });
  const body = h('div', { class: 'aw-briefing__body', tabindex: 0, role: 'region', 'aria-label': 'Briefing text' });

  const back = h('button', { class: 'aw-btn', type: 'button', text: '← Back' });
  const next = h('button', { class: 'aw-btn', type: 'button', text: 'Next →' });
  // Disabled-looking buttons stay focusable so focus is not lost when paging reaches an end.
  back.addEventListener('click', () => back.getAttribute('aria-disabled') !== 'true' && dispatch({ type: 'PAGE', delta: -1 }));
  next.addEventListener('click', () => next.getAttribute('aria-disabled') !== 'true' && dispatch({ type: 'PAGE', delta: 1 }));
  const dots = h('div', { class: 'aw-dots' });
  const status = h('p', { class: 'aw-sr', 'aria-live': 'polite' });
  const all = h('a', { class: 'aw-link aw-briefing__all', text: 'Read everything as a page' });
  // The same link at the end of the text, for a phone: its footer is kept to the buttons (ui.css).
  const allEnd = h('a', { class: 'aw-link aw-briefing__all aw-briefing__all--end', text: 'Read everything as a page' });
  const hintEl = h('span', { class: 'aw-briefing__hint', text: '← → to page · Esc to close' });
  // Optional action under the pages, e.g. "Visit the Sky Deck" at a stop with a room.
  const action = h('button', { class: 'aw-btn aw-btn--primary aw-briefing__action', type: 'button', hidden: true });
  let onAction: (() => void) | null = null;
  action.addEventListener('click', () => onAction?.());
  // Where to go after this stop: the next one not yet seen (the tour), or the chat once all are.
  const onward = createOnwardRow('aw-briefing__onward', { go: 'N', jump: 'J' });

  const paging = h('div', { class: 'aw-briefing__nav' }, back, dots, next);
  const foot = h(
    'div',
    { class: 'aw-briefing__foot' },
    action,
    paging,
    onward.el,
    h('div', { class: 'aw-briefing__meta' }, all, hintEl),
    status,
  );
  // The heading and the text. Docked at the side the heading stays put and the text scrolls under
  // it; on a phone the two scroll as one, so the text has the whole sheet once reading starts and
  // the footer can keep "next stop" on every page (ui.css).
  const scroll = h('div', { class: 'aw-briefing__scroll' }, h('div', { class: 'aw-briefing__head' }, title, sub, period, stats), body, allEnd);
  const el = h(
    'section',
    { class: 'aw-briefing aw-panel', hidden: true, role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'aw-briefing-h', tabindex: -1 },
    h('div', { class: 'aw-briefing__top' }, h('div', { class: 'aw-briefing__where' }, icon.el, kicker), h('div', { class: 'aw-briefing__tools' }, copy, x)),
    scroll,
    foot,
  );

  let shown = '';

  /** Play one of the panel's entrances from its start: 'is-arriving' (the whole panel) or 'is-turning' (a page). */
  function replay(cls: 'is-arriving' | 'is-turning'): void {
    el.classList.remove('is-arriving', 'is-turning');
    void el.offsetWidth;
    el.classList.add(cls);
  }

  return {
    el,
    /** The element that takes focus when the dialog opens. */
    focusTarget: title,
    render(stopId: string, pageIndex: number): void {
      const stop = content.stops.find((s) => s.id === stopId);
      if (!stop) return;
      const key = `${stopId}:${pageIndex}`;
      if (key === shown) return;
      // Another page of the stop already showing turns over; anything else is a fresh panel.
      if (shown.startsWith(`${stopId}:`)) replay('is-turning');
      shown = key;
      const n = stop.briefing.length;
      const idx = Math.min(Math.max(pageIndex, 0), n - 1);
      const page = stop.briefing[idx];
      el.style.setProperty('--accent', ACCENTS[stop.beacon.color]);
      icon.set(stop.beacon.icon, stop.beacon.color);
      setText(kicker, `${stop.label} · ${stop.place}`);
      setText(title, page.title);
      setText(sub, page.subtitle ?? '');
      sub.hidden = !page.subtitle;
      setText(period, page.period ?? '');
      period.hidden = !page.period;
      stats.replaceChildren(...(page.stats ?? []).map((st) => h('div', {}, h('dt', { text: st.label }), h('dd', { text: st.value }))));
      stats.hidden = !page.stats?.length;
      body.innerHTML = blocksHtml(page.blocks, { newTab: true });
      body.scrollTop = scroll.scrollTop = 0;
      dots.replaceChildren(
        ...stop.briefing.map((p, i) => {
          const d = h('button', { class: 'aw-dot', type: 'button', 'aria-label': `Page ${i + 1} of ${n}: ${p.title}` });
          if (i === idx) d.setAttribute('aria-current', 'step');
          d.addEventListener('click', () => dispatch({ type: 'PAGE_SET', page: i }));
          return d;
        }),
      );
      // A stop with one page has nothing to turn: no row of two buttons that do nothing.
      paging.hidden = n < 2;
      back.setAttribute('aria-disabled', String(idx <= 0));
      next.setAttribute('aria-disabled', String(idx >= n - 1));
      const href = stopHash(stopId, idx > 0 ? page.id : undefined);
      all.setAttribute('href', href);
      allEnd.setAttribute('href', href);
      setText(status, `Page ${idx + 1} of ${n}: ${page.title}`);
    },
    reset(): void {
      shown = '';
    },
    /** Show an action button (label and handler), or hide it with null. */
    setAction(a: { label: string; key?: string; run: () => void } | null): void {
      onAction = a?.run ?? null;
      action.hidden = !a;
      if (a) action.replaceChildren(document.createTextNode(a.label), ...(a.key ? [h('span', { class: 'aw-kbd', 'aria-hidden': 'true', text: a.key })] : []));
      if (a?.key) action.setAttribute('aria-keyshortcuts', a.key);
      else action.removeAttribute('aria-keyshortcuts');
    },
    /** Show the "next stop" row (fly there, or jump there), or hide it with null. */
    setNext(a: Onward | null): void {
      onward.set(a);
    },
    /** The panel has just opened at a stop: bring it in, and its contents after it. */
    arrive(): void {
      replay('is-arriving');
    },
    setCloseLabel(text: string): void {
      x.setAttribute('aria-label', text);
    },
  };
}
