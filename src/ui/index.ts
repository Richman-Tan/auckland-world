/**
 * The UI: title, loading, HUD, destinations, briefing, chat, pause and error views, mounted inside
 * opts.root over the canvas. It renders from AppState and dispatches AppEvents on pointer clicks;
 * it never listens to keys and never mutates app state.
 */
import type { AppState, CreateUi, LoadProgress, ProgressView, PromptInfo, Telemetry, UiApi, UiWorld } from '../app/contracts';
import { TOUR_ORDER, onward } from '../app/progress';
import { createScriptedBackend } from '../chat';
import { createRemoteBackend } from '../chat/remote';
import type { StopId } from '../content/types';
import { ringAlt } from '../shared/palette';
import { createBootScene } from './boot/scene';
import { h, readPixelScale, setHidden } from './dom';
import { createHud } from './hud/hud';
import { createWarp } from './hud/warp';
import { loadStage } from './loadStage';
import { loadImage } from './minimap';
import './styles/ui.css';
import './styles/title.css';
import { createArrivalView } from './views/arrival';
import { createBriefingView } from './views/briefing';
import { createChatView } from './views/chat';
import { createLoadingView } from './views/loading';
import { createPauseView, createErrorView } from './views/modals';
import { createNavView } from './views/nav';
import { createRoomView, type RoomSpotInfo } from './views/room';
import { createTitleView } from './views/title';
import { createVeil } from './views/veil';

export const createUi: CreateUi = ({ root, content, dispatch, settings }): UiApi => {
  root.classList.add('aw-ui');

  // The title screen is usually in the page already (prerendered); it has to be found before the
  // root's children are replaced below.
  const title = createTitleView(content, dispatch, root);
  const boot = createBootScene();
  const loading = createLoadingView();
  const hud = createHud(dispatch, settings);
  const warp = createWarp();
  const nav = createNavView(content, dispatch);
  const briefing = createBriefingView(content, dispatch);
  const scripted = createScriptedBackend(content.chatTopics, content.chat);
  const remoteChat = content.stops.some((s) => s.experiences.some((x) => x.kind === 'chat' && x.backend === 'remote'));
  const chat = createChatView(content, dispatch, remoteChat ? createRemoteBackend(scripted) : scripted);
  const room = createRoomView(dispatch);
  const arrival = createArrivalView(content, TOUR_ORDER);
  const veil = createVeil();
  const pause = createPauseView(dispatch, settings);
  const error = createErrorView();
  const attrib = h('a', { class: 'aw-attrib', href: '/page/#credits', text: '© OpenStreetMap · LINZ', 'aria-label': 'Map credits: OpenStreetMap and LINZ' });

  const notice = h('p', { class: 'aw-notice', role: 'status', hidden: true });

  // The boot scene now paints what the root's own background stood in for; a link straight to a
  // stop has its view (app.ts dispatches in this same task), so the title no longer needs hiding.
  root.classList.add('aw-live');
  document.documentElement.classList.remove('aw-deep');
  root.replaceChildren(boot.el, title.el, loading.el, hud.el, warp.el, room.el, arrival.el, nav.el, briefing.el, chat.el, pause.el, error.el, attrib, notice, veil.el, room.fade);

  const roomOf = (id: StopId) =>
    content.stops.find((s) => s.id === id)?.experiences.find((x) => x.kind === 'room' && x.status === 'live') as
      | { kind: 'room'; label?: string }
      | undefined;

  const stopLabel = (id: StopId | null): string | null => content.stops.find((s) => s.id === id)?.label ?? null;

  let state: AppState = { kind: 'title' };
  let progress: ProgressView | null = null;
  let autopilotTarget: StopId | null = null;
  let focusKey = '';
  let lastPlaneKey = '';
  let latest: Telemetry | null = null;

  function syncPixelScale(): void {
    const px = readPixelScale();
    hud.setPixelScale(px);
  }
  syncPixelScale();
  window.addEventListener('resize', syncPixelScale);

  function focusOnce(key: string, el: HTMLElement | (() => HTMLElement)): void {
    if (key === focusKey) return;
    focusKey = key;
    // Wait a frame so the element is laid out after being unhidden. A getter is resolved then too:
    // a digit key opens the map and picks a stop in the same tick, and focus should land on that stop.
    requestAnimationFrame(() => (typeof el === 'function' ? el() : el).focus({ preventScroll: true }));
  }

  /** The stop whose panel (briefing or chat) a view shows, if it shows one. */
  const panelStop = (s: AppState): StopId | null => (s.kind === 'briefing' || s.kind === 'chat' ? s.stop : null);

  /**
   * The "next stop" row under a briefing, a room's page or the chat: the next stop not yet seen,
   * or the chat once everything has been. From there GO_TO_STOP flies it on autopilot, and PORTAL
   * jumps it.
   */
  function syncOnward(view: AppState): void {
    const here = view.kind === 'briefing' || view.kind === 'chat' || (view.kind === 'room' && view.panel !== null) ? view.stop : null;
    const to = here && progress ? onward(progress, here) : null;
    const next = to
      ? {
          label: to.finale ? "That's everything. Say hello" : `Next stop: ${stopLabel(to.stop) ?? ''}`,
          to: stopLabel(to.stop) ?? 'the next stop',
          run: () => dispatch({ type: 'GO_TO_STOP', stop: to.stop }),
          jump: () => dispatch({ type: 'PORTAL', stop: to.stop }),
        }
      : null;
    briefing.setNext(view.kind !== 'chat' ? next : null);
    chat.setNext(view.kind === 'chat' ? next : null);
  }

  function sync(next: AppState): void {
    const before: AppState = state.kind === 'paused' ? state.resumeTo : state;
    state = next;
    // 'hidden' pauses (tab hidden) show nothing: keep rendering what was underneath.
    const view: AppState = next.kind === 'paused' ? next.resumeTo : next;
    // Cut through black when stepping into or out of a room.
    if ((before.kind === 'room') !== (view.kind === 'room') && before.kind !== 'title' && before.kind !== 'loading') room.flash();
    const menu = next.kind === 'paused' && next.reason === 'menu';
    root.dataset.state = menu ? 'paused' : view.kind;

    setHidden(title.el, view.kind !== 'title');
    setHidden(loading.el, view.kind !== 'loading');
    setHidden(error.el, view.kind !== 'error');
    setHidden(nav.el, view.kind !== 'nav');
    const panel = view.kind === 'briefing' || (view.kind === 'room' && view.panel !== null);
    setHidden(briefing.el, !panel);
    setHidden(room.el, view.kind !== 'room');
    // With a screen's page open, the walking prompts step aside.
    room.el.classList.toggle('is-panel', view.kind === 'room' && view.panel !== null);
    setHidden(chat.el, view.kind !== 'chat');
    setHidden(pause.el, !menu);
    setHidden(attrib, view.kind === 'title' || view.kind === 'loading' || view.kind === 'error');
    // The pause menu and the destinations map are modal: what stays visible underneath (HUD prompt,
    // an open briefing or chat, the room's Leave button) must not take focus while Tab moves around.
    for (const under of [hud.el, warp.el, room.el, briefing.el, chat.el]) under.inert = menu;
    attrib.inert = menu || view.kind === 'nav';

    const hudOn = view.kind === 'flying' || view.kind === 'autopilot' || view.kind === 'portal' || view.kind === 'briefing' || view.kind === 'chat';
    hud.setActive(hudOn);
    if (view.kind === 'autopilot') {
      autopilotTarget = view.target;
      hud.setAutopilotLabel(`AUTOPILOT · ${stopLabel(view.target) ?? ''} · ${view.phase.toUpperCase()}`);
    } else {
      autopilotTarget = null;
      hud.setAutopilotLabel(view.kind === 'portal' ? `JUMP · ${stopLabel(view.target) ?? ''}` : null);
      warp.hide();
    }
    // A flight on autopilot can be skipped at any point.
    hud.setSkip(view.kind === 'autopilot' ? (stopLabel(view.target) ?? '') : null);
    if (view.kind !== 'portal') veil.set(null);

    if (view.kind === 'nav') nav.show(true, view.selected);
    else nav.show(false, null);

    if (view.kind === 'briefing') briefing.render(view.stop, view.page);
    else if (view.kind === 'room' && view.panel !== null) briefing.render(view.stop, view.panel);
    else briefing.reset();
    // Reaching a stop, however it was reached: the title card, and the panel makes an entrance.
    // (Coming back from the pause menu is not reaching it: `before` is what was under the menu.)
    const here = panelStop(view);
    if (here && here !== panelStop(before)) {
      arrival.play(here, progress);
      if (view.kind === 'chat') chat.arrive();
      else briefing.arrive();
    } else if (!here) {
      arrival.cancel();
      // A screen's page opening over the room comes in the same way, without the card.
      if (view.kind === 'room' && view.panel !== null && !(before.kind === 'room' && before.panel !== null)) briefing.arrive();
    }
    const roomHere = view.kind === 'briefing' ? roomOf(view.stop) : undefined;
    briefing.setAction(
      roomHere ? { label: `Visit the ${roomHere.label ?? 'room'}`, key: 'E', run: () => dispatch({ type: 'ENTER_ROOM', stop: (view as { stop: StopId }).stop }) } : null,
    );
    briefing.setCloseLabel(view.kind === 'room' ? 'Close and keep walking' : 'Close briefing');
    syncOnward(view);
    if (view.kind === 'room') {
      const stop = content.stops.find((s) => s.id === view.stop);
      room.setPlace(`${roomOf(view.stop)?.label ?? 'Room'} · ${stop?.place ?? ''}`);
    } else {
      room.setSpot(null);
    }

    if (view.kind === 'chat') chat.open(view.stop);
    else chat.hide();

    if (view.kind === 'error') error.set(view.reason, view.message);

    // Move focus into whatever dialog just opened.
    if (menu) focusOnce('pause', pause.focusTarget);
    else if (view.kind === 'title') focusOnce('title', title.focusTarget);
    else if (view.kind === 'nav') focusOnce('nav', () => nav.focusTarget());
    else if (view.kind === 'briefing') focusOnce(`briefing:${view.stop}`, briefing.focusTarget);
    else if (view.kind === 'room' && view.panel !== null) focusOnce(`room-panel:${view.stop}`, briefing.focusTarget);
    else if (view.kind === 'chat') focusOnce(`chat:${view.stop}`, chat.focusTarget());
    else if (view.kind === 'error') focusOnce('error', error.focusTarget);
    else {
      if (focusKey && focusKey !== 'scene') pause.reset();
      focusKey = view.kind === 'loading' ? 'loading' : 'scene';
    }
    syncPixelScale();
  }

  sync(state);

  return {
    sync,
    setLoading(p: LoadProgress) {
      loading.set(p);
      title.setProgress(p);
      boot.setProgress(loadStage(p).fraction);
    },
    setLoadFailed() {
      title.setFailed();
    },
    updateTelemetry(t: Telemetry) {
      latest = t;
      hud.update(t);
      if (autopilotTarget) warp.update(t, t.target?.label ?? stopLabel(autopilotTarget));
      if (state.kind === 'nav') {
        const k = `${Math.round(t.plane.x / 5)}|${Math.round(t.plane.z / 5)}|${Math.round(t.plane.headingRad * 20)}`;
        if (k !== lastPlaneKey) {
          lastPlaneKey = k;
          nav.setPlane(t.plane);
        }
      }
    },
    toast(text, kind) {
      hud.toast(text, kind);
    },
    setNotice(text) {
      notice.textContent = text ?? '';
      setHidden(notice, !text);
    },
    setPrompt(p: PromptInfo | null) {
      hud.setPrompt(p);
    },
    setRoomSpot(s: RoomSpotInfo | null) {
      room.setSpot(s);
    },
    obstruction() {
      const el = !briefing.el.hidden ? briefing.el : !chat.el.hidden ? chat.el : null;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      // Docked on the right (desktop), or a sheet across the bottom (phones).
      // (Clamped: while the panel is still sliding in, part of it is off the screen.)
      return r.left > innerWidth * 0.3 ? { right: Math.max(0, innerWidth - r.left), bottom: 0 } : { right: 0, bottom: Math.max(0, innerHeight - r.top) };
    },
    focusScene() {
      focusKey = 'scene';
      document.getElementById('scene')?.focus({ preventScroll: true });
    },
    setProgress(p: ProgressView) {
      progress = p;
      title.setSeen(p);
      nav.setSeen(p);
      syncOnward(state.kind === 'paused' ? state.resumeTo : state);
    },
    flash() {
      room.flash();
    },
    setVeil(v) {
      const stop = v ? content.stops.find((s) => s.id === v.stop) : null;
      veil.set(v && stop ? { close: v.close, open: v.open, time: v.time, color: stop.beacon.color, alt: ringAlt(stop.beacon.color) } : null);
    },
    titleRight() {
      // The title's text is centred and spans the screen, so every beacon icon is behind it.
      return title.el.hidden ? null : innerWidth;
    },
    setPageHref(href: string) {
      error.setPageHref(href);
    },
    reveal() {
      title.setReady();
      root.classList.add('aw-revealing');
      return boot.reveal().then(() => {
        root.classList.remove('aw-revealing');
        root.classList.add('aw-world-ready');
      });
    },
    setClock(text: string | null) {
      title.setClock(text);
    },
    setWorld(world: UiWorld) {
      hud.setWorld(world, null);
      nav.setWorld(world, null);
      if (latest) nav.setPlane(latest.plane);
      void loadImage(world.minimapUrl).then((img) => {
        hud.setWorld(world, img);
        nav.setWorld(world, img);
        if (latest) nav.setPlane(latest.plane);
      });
    },
  };
};

export { createUi as default };
