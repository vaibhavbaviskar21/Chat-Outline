import { ChatGPTAdapter, OBSERVED_ATTRIBUTES } from './chatgpt';
import { HistoryIndex, seekHistory, visibleEntries, walkHistory } from './history';
import { conversationId, PORT, PORT_PROTOCOL, type ColorMode, type Jump, type PageEvent, type PageRequest } from './model';

// Keep DOM identity for the lifetime of this document, even if Chrome reconnects the panel.
const owner = new WeakMap<HTMLElement, { conversation: string; id: string | undefined }>();
type History = { index: HistoryIndex; coverage: 'observed' | 'partial' | 'finished' };
type Snapshot = Extract<PageEvent, { type: 'snapshot' }>;
type HistoryEvent = Extract<PageEvent, { type: 'history' }>;
const emptyScanDelays = [250, 900, 2200];
let cached: { route: string; history: History } | undefined;
let attemptedRoute: string | undefined;
let session: ReturnType<typeof createSession> | undefined;

function pageColorMode(): ColorMode | null {
  const root = document.documentElement;
  const mode = root.dataset.theme;
  if (mode === 'dark' || mode === 'light') return mode;
  if (root.classList.contains('dark')) return 'dark';
  if (root.classList.contains('light')) return 'light';
  const scheme = getComputedStyle(root).colorScheme;
  return scheme === 'dark' || scheme === 'light' ? scheme : null;
}

chrome.runtime.onConnect.addListener(port => {
  if (port.name === PORT) (session ??= createSession()).attach(port);
});

function createSession() {
  const adapter = new ChatGPTAdapter();
  const ports = new Set<chrome.runtime.Port>();
  function deliver(port: chrome.runtime.Port, event: PageEvent) {
    try { port.postMessage(event); }
    catch { /* The panel closed while the page was processing an event. */ }
  }
  let snapshot: Snapshot | undefined;
  let historyEvent: HistoryEvent | undefined;
  function send(event: PageEvent) {
    if (event.type === 'snapshot') snapshot = event;
    if (event.type === 'history') historyEvent = event;
    for (const port of ports) deliver(port, event);
  }
  let route = '';
  let revision = 0;
  let current: string | null = null;
  let timer = 0;
  let frame = 0;
  let signature = '';
  let operation: AbortController | undefined;
  let activeScan: { controller: AbortController; jump?: Jump } | undefined;
  let history: History | undefined;
  let autoTimer = 0;
  let emptyTimer = 0;
  let emptyAttempts = 0;
  const interactionEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  let colorMode = pageColorMode();
  const appearance = new MutationObserver(() => {
    const next = pageColorMode();
    if (next === colorMode) return;
    colorMode = next;
    send({ type: 'appearance', colorMode });
  });
  appearance.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });

  function refresh(force = false) {
    let stage: 'locate' | 'extract' | 'publish' = 'locate';
    try {
      scan(force, next => { stage = next; });
    } catch {
      send({ type: 'scanFailed', stage });
    }
  }

  function scan(force: boolean, at: (stage: 'extract' | 'publish') => void) {
    clearTimeout(timer);
    timer = 0;
    const nextRoute = location.pathname;
    if (route !== nextRoute) {
      operation?.abort('route changed');
      operation = undefined;
      activeScan = undefined;
      clearTimeout(autoTimer);
      autoTimer = 0;
      clearTimeout(emptyTimer);
      emptyTimer = 0;
      emptyAttempts = 0;
      historyEvent = undefined;
      if (cached?.route !== nextRoute) cached = undefined;
      if (attemptedRoute !== nextRoute) attemptedRoute = undefined;
      history = cached?.history;
      route = nextRoute;
      signature = '';
      adapter.reset();
    }
    if (force) adapter.reset();
    const elements = adapter.candidates();
    const conversation = conversationId(location.href);
    // SPA transitions can keep the last thread mounted while loading its replacement.
    const waiting = elements.some(element => {
      const previous = owner.get(element);
      return previous && previous.conversation !== conversation && previous.id === adapter.stableId(element);
    });
    at('extract');
    const capture = adapter.read(waiting ? [] : elements);
    if (waiting) {
      capture.title = 'ChatGPT conversation';
      capture.coverage = 'Waiting for the new conversation to load.';
    } else if (conversation) {
      for (const element of elements) {
        owner.set(element, { conversation, id: adapter.stableId(element) });
      }
    }
    if (conversation && !waiting) {
      const scroll = adapter.scrollContainer();
      if (scroll && capture.messages.length) {
        const window = visibleEntries(adapter, scroll);
        if (!history || !history.index.add(window, 'live')) {
          const index = new HistoryIndex();
          index.add(window);
          history = { index, coverage: history ? 'partial' : 'observed' };
          cached = { route, history };
          signature = '';
        }
      }
      if (history) {
        capture.messages = history.index.messages();
        if (history.coverage === 'finished') capture.coverage = 'Scanned from start to end. Coverage depends on what ChatGPT made available.';
        if (history.coverage === 'partial') capture.coverage = 'Partial history scan. Some messages may be missing.';
      }
    }
    if (!waiting) scheduleHistory();
    const hasPrompt = capture.messages.some(message => message.role === 'user');
    if (hasPrompt) {
      clearTimeout(emptyTimer);
      emptyTimer = 0;
      emptyAttempts = 0;
    } else if (capture.conversationId && !emptyTimer && !operation && !document.hidden) {
      const delay = emptyScanDelays[emptyAttempts];
      if (delay !== undefined) {
        emptyAttempts++;
        emptyTimer = window.setTimeout(() => {
          emptyTimer = 0;
          if (operation || document.hidden) return;
          adapter.rescan();
          refresh();
        }, delay);
      }
    }
    const diagnostics = force || !hasPrompt
      ? { ...adapter.diagnostics(), waitingForRoute: Number(waiting) } : undefined;
    at('publish');
    const nextSignature = JSON.stringify([capture.title, capture.coverage, history?.index.revision ?? capture.messages, diagnostics]);
    const nextCurrent = adapter.current();
    if (!force && nextSignature === signature) {
      if (nextCurrent !== current) {
        current = nextCurrent;
        send({ type: 'position', revision, current });
      }
      return;
    }
    signature = nextSignature;
    current = nextCurrent;
    send({ type: 'snapshot', route, revision: ++revision, capture, current, candidates: elements.length, waiting,
      titleRead: !!document.title.trim(), diagnostics });
  }

  function position() {
    if (frame || operation) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (route !== location.pathname) refresh();
      const next = adapter.current();
      if (next === current) return;
      current = next;
      send({ type: 'position', revision, current });
    });
  }

  const mutations = new MutationObserver(records => {
    let changed = false;
    for (const record of records) changed = adapter.invalidate(record) || changed;
    if (route !== location.pathname) refresh();
    else if (changed && !timer && !operation) timer = window.setTimeout(refresh, 450);
  });
  mutations.observe(document.body, {
    subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: OBSERVED_ATTRIBUTES,
  });
  const title = document.querySelector('title');
  if (title) mutations.observe(title, { subtree: true, childList: true, characterData: true });
  function checkRoute() {
    if (route !== location.pathname) refresh();
  }
  const navigation = (window as Window & { navigation?: EventTarget }).navigation;
  navigation?.addEventListener('currententrychange', checkRoute);
  const routeTimer = navigation ? undefined : setInterval(checkRoute, 250);
  window.addEventListener('scroll', position, true);
  window.addEventListener('resize', position);
  function manualInput(event: Event) {
    if (!event.isTrusted) return;
    if (operation) operation.abort('manual input');
    if (autoTimer) {
      clearTimeout(autoTimer);
      autoTimer = 0;
      scheduleHistory();
    }
  }
  for (const name of interactionEvents) window.addEventListener(name, manualInput, { passive: true, capture: true });

  function scheduleHistory() {
    if (autoTimer || operation || history?.coverage === 'finished' || attemptedRoute === route || !ports.size ||
      document.hidden || !conversationId(location.href) || !adapter.shouldIndexHistory()) return;
    const scheduledRoute = route;
    autoTimer = window.setTimeout(() => {
      autoTimer = 0;
      if (location.pathname === scheduledRoute && !document.hidden) void loadHistory();
    }, 750);
  }
  function visibilityChanged() {
    if (document.hidden) {
      clearTimeout(autoTimer);
      autoTimer = 0;
      operation?.abort('tab hidden');
    } else if (snapshot?.capture.conversationId && !snapshot.capture.messages.some(message => message.role === 'user')) {
      adapter.rescan();
      refresh();
    } else scheduleHistory();
  }
  document.addEventListener('visibilitychange', visibilityChanged);

  async function loadHistory() {
    if (operation) return;
    clearTimeout(autoTimer);
    autoTimer = 0;
    const scroll = adapter.scrollContainer();
    if (!history || !scroll || !adapter.targets.length || !conversationId(location.href)) {
      send({ type: 'history', state: 'unavailable', count: 0 });
      return;
    }
    const controller = new AbortController();
    const startingRoute = route;
    const scan: NonNullable<typeof activeScan> = { controller };
    activeScan = scan;
    operation = controller;
    clearTimeout(timer);
    timer = 0;
    send({ type: 'history', state: 'scanning', count: 0 });
    let state: Exclude<HistoryEvent['state'], 'scanning'> = 'unavailable';
    let result: Awaited<ReturnType<typeof walkHistory>> | undefined;
    try {
      result = await walkHistory(adapter, scroll, controller.signal,
        count => send({ type: 'history', state: 'scanning', count }));
      if (operation !== controller || location.pathname !== startingRoute) return;
      if (result.finished && !controller.signal.aborted) {
        history = { index: result.index, coverage: 'finished' };
        cached = { route, history };
        signature = '';
      } else if (result.index.count && history.index.include(result.index) && history.coverage === 'observed') {
        history.coverage = 'partial';
      }
      if (controller.signal.aborted) state = 'cancelled';
      else if (result.index.count) state = result.finished ? 'finished' : 'partial';
    } catch {
      state = 'unavailable';
    } finally {
      if (operation === controller) {
        operation = undefined;
        activeScan = undefined;
        if (controller.signal.reason !== 'tab hidden' && location.pathname === startingRoute) attemptedRoute = startingRoute;
        adapter.rescan();
        if (location.pathname === startingRoute && scan.jump) {
          send({ type: 'history', state: 'paused', count: history.index.count });
          await jumpTo(scan.jump, scroll);
          if (location.pathname === startingRoute && !operation) refresh();
        } else {
          refresh();
          if (location.pathname === startingRoute) send({ type: 'history', state, count: result?.index.count ?? 0 });
        }
      }
    }
  }

  async function jumpTo(jump: Jump, scanScroller?: Element) {
    if (route !== location.pathname) refresh();
    const fail = (outcome: 'stale route' | 'stale snapshot' | 'target unavailable') =>
      send({ type: 'jumpResult', revision: jump.revision, outcome });
    if (jump.route !== route) return fail('stale route');
    if (jump.revision !== revision && !history?.index.find(jump.id)) return fail('stale snapshot');
    if (activeScan && operation === activeScan.controller) {
      activeScan.jump = jump;
      operation.abort('jump requested');
      return;
    }
    if (operation) return fail('target unavailable');
    if (autoTimer) {
      clearTimeout(autoTimer);
      autoTimer = 0;
      attemptedRoute = route;
      send({ type: 'history', state: 'paused', count: snapshot?.capture.messages.length ?? 0 });
    }
    if (!adapter.jumpTarget(jump.id) && history) {
      const scroll = scanScroller?.isConnected ? scanScroller : adapter.scrollContainer();
      if (!scroll) return fail('target unavailable');
      const controller = new AbortController();
      operation = controller;
      clearTimeout(timer);
      timer = 0;
      let found = false;
      try {
        found = await seekHistory(adapter, scroll, history.index, jump.id, controller.signal);
      } catch {
        found = false;
      } finally {
        if (operation !== controller) return;
        operation = undefined;
        refresh();
      }
      if (!found) return fail('target unavailable');
    }
    const box = adapter.jumpTarget(jump.id, jump.section);
    if (!box) return fail('target unavailable');
    const before = Math.round(box.getBoundingClientRect().top);
    box.scrollIntoView({ block: 'start', behavior: 'instant' });
    const after = Math.round(box.getBoundingClientRect().top);
    send({ type: 'jumpResult', revision, outcome: 'scroll requested', before, after });
    current = jump.id;
    send({ type: 'position', revision, current });
    position();
  }

  function requestPage(request: PageRequest) {
    if ('refresh' in request) {
      if (!operation) refresh(true);
    } else if ('type' in request) {
      if (request.type === 'loadHistory') void loadHistory();
      else operation?.abort('cancelled');
    } else void jumpTo(request);
  }

  function close() {
    operation?.abort('panel closed');
    operation = undefined;
    activeScan = undefined;
    clearTimeout(autoTimer);
    clearTimeout(emptyTimer);
    appearance.disconnect();
    mutations.disconnect();
    clearInterval(routeTimer);
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    navigation?.removeEventListener('currententrychange', checkRoute);
    window.removeEventListener('scroll', position, true);
    window.removeEventListener('resize', position);
    document.removeEventListener('visibilitychange', visibilityChanged);
    for (const name of interactionEvents) window.removeEventListener(name, manualInput, true);
    session = undefined;
  }

  return {
    attach(port: chrome.runtime.Port) {
      ports.add(port);
      port.onMessage.addListener(requestPage);
      port.onDisconnect.addListener(() => {
        ports.delete(port);
        if (!ports.size) close();
      });
      const pageKind = !conversationId(location.href) ? 'other'
        : location.pathname.startsWith('/g/') ? 'project' : 'conversation';
      deliver(port, { type: 'hello', protocol: PORT_PROTOCOL, pageKind });
      deliver(port, { type: 'appearance', colorMode });
      if (snapshot?.route === location.pathname) {
        deliver(port, { ...snapshot, current });
        if (historyEvent?.state === 'scanning') deliver(port, historyEvent);
      } else refresh(true);
    },
  };
}
