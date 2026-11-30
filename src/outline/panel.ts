import './panel.css';
import { branchLabel, captureBranch, parseExport, type ExportConversation } from './export';
import { exportCapture, exportFilename, exportTypes, type ExportFormat } from './download';
import { chunkRequest, chunkTranscript, mergeRequest, summaryRequest } from './handoff';
import { libraryItems, libraryPrefix, libraryRoute, type LibraryItem } from './library';
import { isChatGPT, pairTurns, PORT, PORT_PROTOCOL, type Capture, type ColorMode, type Jump, type Message, type PageEvent, type Turn } from './model';
import { bookmarkColors, bookmarkKey, Bookmarks, matchingTarget, type Bookmark } from './navigation';
import { excerptAt, matchesSection } from './search';

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

const connectionStatus = element('connection');
const feedback = element('feedback');
const source = element<HTMLSelectElement>('source');
const conversation = element<HTMLSelectElement>('conversation');
const branch = element<HTMLSelectElement>('branch');
const filter = element<HTMLInputElement>('filter');
const onlyBookmarks = element<HTMLInputElement>('bookmarks-only');
const searchScope = element<HTMLSelectElement>('search-scope');
const recent = element<HTMLSelectElement>('recent');
const brief = element<HTMLTextAreaElement>('brief');
const list = element('turns');
const chunkSelect = element<HTMLSelectElement>('chunk-select');
const manual = element<HTMLTextAreaElement>('manual-copy');
const settings = element('source-settings');
const settingsToggle = element<HTMLButtonElement>('settings-toggle');
const rebuildHistory = element<HTMLButtonElement>('rebuild-history');
const cancelHistory = element<HTMLButtonElement>('cancel-history');
const resumeHistory = element<HTMLButtonElement>('resume-history');
const historyStatus = element('history-status');
const logSection = element<HTMLDetailsElement>('connection-log');
const logField = element<HTMLTextAreaElement>('connection-events');
const buildVersion = chrome.runtime.getManifest().version;
const started = performance.now();
const logEntries: string[] = [];
const themeRadios = document.querySelectorAll<HTMLInputElement>('input[name="theme"]');
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
const themeKey = 'appearance';
type Theme = 'chatgpt' | ColorMode;
let theme: Theme = 'chatgpt';
let chatColorMode: ColorMode | null = null;
let themeChanged = false;
const navigation = ['first', 'previous', 'next', 'last'] as const;
type Direction = typeof navigation[number];

const store = new Bookmarks(chrome.storage.local);
let bookmarks = new Map<string, Bookmark>();
let bookmarkRead = 0;
let library: Array<[string, LibraryItem]> = [];
let libraryRead = 0;
let imports: ExportConversation[] = [];
let imported: Capture | undefined;
let live: Capture | undefined;
let layoutCounts: Record<string, number> | undefined;
let scanSummary = '';
let historyBusy = false;
let historyState: Extract<PageEvent, { type: 'history' }>['state'] | undefined;
let selected: Capture | undefined;
let turns: Turn[] = [];
const turnIndex = new Map<string, { index: number; message: Message }>();
const visibleRows = new Map<number, HTMLLIElement>();
const searchText = new Map<string, { source: string; text: string; normalized: string }>();
let activeRow: HTMLLIElement | undefined;
let current: string | null = null;
let route = '';
let expectedRoute: string | undefined;
let revision = 0;
let chunks: ReturnType<typeof chunkTranscript> = [];
let tabId: number | undefined;
let windowId: number | undefined;
let port: chrome.runtime.Port | undefined;
let pageReady = false;
let generation = 0;
let fileGeneration = 0;
let connectionTimer = 0;
let view = 'outline';
let rowCache = new Map<string, { key: string; node: HTMLLIElement }>();
const expandedSections = new Set<string>();
let chunkCapture: Capture | undefined;
let handoffSource: Capture | string | undefined;

function log(message: string) {
  logEntries.push(((performance.now() - started) / 1000).toFixed(2) + 's  ' + message);
  if (logEntries.length > 40) logEntries.shift();
  logField.value = 'Chat Outline v' + buildVersion + '\n' + logEntries.join('\n');
  if (layoutCounts) logField.value += '\n\nLatest page scan\n' + JSON.stringify(layoutCounts, null, 2);
  if (document.activeElement !== logField) logField.scrollTop = layoutCounts ? 0 : logField.scrollHeight;
}

function activeTurn(): number {
  if (!live || !current) return -1;
  const entry = turnIndex.get(current);
  return entry && target(entry.message) === current ? entry.index : -1;
}

function target(message: Message): string | undefined {
  return selected && matchingTarget(selected, message, live);
}

function jump(message: Message, section?: string) {
  const id = target(message);
  if (!port || !id) {
    log('panel: jump skipped (' + (!port ? 'no tab connection' : 'no matching message') + ')');
    return;
  }
  const request: Jump = { id, route, revision, section };
  feedback.textContent = '';
  try {
    port.postMessage(request);
    log('panel: jump sent (' + (section === undefined ? message.role : 'answer section') + ')');
  } catch {
    log('panel: jump could not be sent');
    feedback.textContent = 'The connection changed. Use Refresh / reconnect and try again.';
  }
}

function navigationIndex(direction: Direction, index: number) {
  switch (direction) {
    case 'first': return 0;
    case 'previous': return index - 1;
    case 'next': return index + 1;
    case 'last': return turns.length - 1;
  }
}

function go(direction: Direction) {
  const turn = turns[navigationIndex(direction, activeTurn())];
  if (turn) jump(turn.prompt);
}

function updatePosition() {
  const index = activeTurn();
  for (const direction of navigation) {
    const prompt = turns[navigationIndex(direction, index)]?.prompt;
    element<HTMLButtonElement>(direction).disabled = !prompt || !target(prompt);
  }
  const row = visibleRows.get(index + 1);
  if (row !== activeRow) {
    activeRow?.removeAttribute('aria-current');
    row?.setAttribute('aria-current', 'true');
    activeRow = row;
  }
  const reading = element('reading');
  const label = index < 0 ? '' : 'Reading turn ' + (index + 1) + ' of ' + turns.length;
  if (reading.textContent !== label) reading.textContent = label;
  element<HTMLButtonElement>('reveal').disabled = index < 0;
}

function button(label: string, action: () => void): HTMLButtonElement {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = label;
  control.onclick = action;
  return control;
}

function searchable(message: Message) {
  const saved = searchText.get(message.id);
  if (saved?.source === message.text) return saved;
  const text = message.text.replace(/\s+/g, ' ').trim();
  const entry = { source: message.text, text, normalized: text.toLowerCase() };
  searchText.set(message.id, entry);
  return entry;
}

function setBookmark(key: string, value: boolean | Bookmark) {
  return store.set(key, value).catch(() => {
    feedback.textContent = 'Could not update this bookmark. Try again.';
    return false;
  });
}

function renderOutline() {
  const query = filter.value.trim().replace(/\s+/g, ' ').toLowerCase();
  const scope = searchScope.value;
  const limit = Number(recent.value);
  const candidates = limit ? turns.slice(-limit) : turns;
  function detail(message: Message, section?: string) {
    const key = selected && bookmarkKey(selected, message, section);
    return { key, saved: key ? bookmarks.get(key) : undefined };
  }
  function matchesNote(saved?: Bookmark) {
    return !!saved && (saved.label + '\n' + saved.note).toLowerCase().includes(query);
  }
  const rows = candidates.flatMap(turn => {
    const label = turn.prompt.text.replace(/\s+/g, ' ').trim();
    const excerpt = label.length > 190 ? label.slice(0, 190) + '…' : label || 'Prompt text unavailable';
    const promptBookmark = detail(turn.prompt);
    const answers = turn.answers.map(answer => ({
      answer, ...detail(answer),
      match: query && (scope === 'all' || scope === 'answers') && searchable(answer).normalized.includes(query),
    }));
    const sections = answers.flatMap(({ answer }) => (answer.sections ?? []).map(section => {
      const bookmark = detail(answer, section.key);
      return { answer, section, ...bookmark, match: scope !== 'prompts' &&
        (matchesSection(section.title, query) || matchesNote(bookmark.saved)) };
    }));
    const hasSaved = !!promptBookmark.saved || answers.some(item => item.saved) || sections.some(item => item.saved);
    const promptMatch = query && (scope === 'all' || scope === 'prompts') &&
      (searchable(turn.prompt).normalized.includes(query) || matchesNote(promptBookmark.saved));
    const savedSubset = onlyBookmarks.checked && !promptBookmark.saved;
    const matchedSections = query ? sections.filter(item => item.match && (!savedSubset || item.saved)) : [];
    const matchedAnswers = query ? answers.filter(item => (!savedSubset || item.saved) &&
      (item.match || scope !== 'sections' && scope !== 'prompts' && matchesNote(item.saved))) : [];
    if ((onlyBookmarks.checked && !hasSaved) || (query && !promptMatch && !matchedSections.length && !matchedAnswers.length)) return [];
    const displayedSections = matchedSections.length ? matchedSections : savedSubset
      ? sections.filter(item => item.saved) : sections;
    const snippets = matchedSections.length ? [] : matchedAnswers.slice(0, 3).map(({ answer }) => ({
      answer, parts: excerptAt(searchable(answer).text, query),
    }));
    return [{ turn, excerpt, promptBookmark, promptMatch: promptMatch && !matchedSections.length, answers,
      relevance: matchedSections.length ? 2 : promptMatch ? 1 : 0, sections: displayedSections,
      totalSections: sections.length, expand: !!matchedSections.length || onlyBookmarks.checked && displayedSections.some(item => item.saved),
      enabled: !!target(turn.prompt), snippets }];
  });
  if (query) rows.sort((a, b) => b.relevance - a.relevance);
  const nextRows = new Map<string, { key: string; node: HTMLLIElement }>();
  visibleRows.clear();
  for (const { turn, excerpt, promptBookmark, promptMatch, enabled, answers, sections, totalSections, expand, snippets } of rows) {
    const signature = JSON.stringify([turn.number, excerpt, promptBookmark, enabled, answers.map(({ answer, saved }) => [answer.id, !!target(answer), saved]),
      totalSections, expand, query, promptMatch, sections.map(({ answer, section, saved }) => [answer.id, section.key, section.title, saved, !!canJumpSection(answer, section.key)]),
      snippets.map(({ answer, parts }) => [answer.id, parts])]);
    const cached = rowCache.get(turn.prompt.id);
    if (cached?.key === signature) {
      nextRows.set(turn.prompt.id, cached);
      visibleRows.set(turn.number, cached.node);
      continue;
    }
    const row = document.createElement('li');
    row.dataset.turn = String(turn.number);
    const heading = document.createElement('div');
    heading.className = 'turn-heading';
    const prompt = button('', () => jump(turn.prompt));
    prompt.className = 'prompt';
    const number = document.createElement('span');
    number.className = 'turn-number';
    number.textContent = String(turn.number);
    const title = document.createElement('span');
    appendMatch(title, promptBookmark.saved?.label || excerpt, query);
    prompt.append(number, title);
    prompt.disabled = !enabled;
    if (promptMatch) prompt.dataset.searchResult = '';
    if (!enabled) prompt.title = 'This prompt has no matching message in the open conversation.';
    heading.append(prompt);
    const { key, saved } = promptBookmark;
    if (key) heading.append(bookmarkButton(saved, 'Bookmark turn ' + turn.number, key));
    heading.append(itemButton(turn.prompt, undefined, 'Turn ' + turn.number + ' options'));
    row.append(heading);
    if (saved?.note) row.append(note(saved.note));
    const actions = document.createElement('div');
    actions.className = 'turn-actions';
    const group = document.createElement('span');
    group.className = 'answers';
    answers.forEach(({ answer, saved }, i) => {
      if (target(answer)) group.append(button(saved?.label || (i === 0 ? 'Answer' : 'Answer ' + (i + 1)), () => jump(answer)));
      const control = itemButton(answer, undefined, 'Answer ' + (i + 1) + ' options');
      control.classList.toggle('saved-item', !!saved);
      control.dataset.color = saved?.color ?? '';
      group.append(control);
    });
    let details: HTMLDetailsElement | undefined;
    if (sections.length) {
      details = document.createElement('details');
      details.className = 'answer-sections';
      details.open = expand || expandedSections.has(turn.prompt.id);
      const summary = document.createElement('summary');
      summary.textContent = 'Sections (' + totalSections + ')';
      const sectionList = details;
      sectionList.append(summary);
      const fillSections = () => sectionList.append(...sections.map(({ answer, section, saved, match }) => {
        const item = document.createElement('div');
        item.className = 'section-row';
        const control = button('', () => jump(answer, section.key));
        appendMatch(control, saved?.label || section.title, query);
        control.className = 'answer-section';
        control.disabled = !canJumpSection(answer, section.key);
        if (query && match) control.dataset.searchResult = '';
        const options = itemButton(answer, section, section.title + ' options');
        if (saved) options.classList.add('saved-item');
        options.dataset.color = saved?.color ?? '';
        item.append(control, options);
        if (saved?.note) item.append(note(saved.note));
        return item;
      }));
      if (sectionList.open) fillSections();
      sectionList.ontoggle = () => {
        if (sectionList.open && !summary.nextElementSibling) fillSections();
        if (query || onlyBookmarks.checked) return;
        if (sectionList.open) expandedSections.add(turn.prompt.id);
        else expandedSections.delete(turn.prompt.id);
      };
      actions.append(group, details);
    } else actions.append(group);
    for (const { answer, parts } of snippets) {
      const hit = button('', () => jump(answer));
      hit.className = 'search-hit';
      hit.dataset.searchResult = '';
      hit.disabled = !target(answer);
      if (parts) renderMatch(hit, parts);
      else hit.textContent = 'Matching answer bookmark';
      actions.append(hit);
    }
    row.append(actions);
    visibleRows.set(turn.number, row);
    nextRows.set(turn.prompt.id, { key: signature, node: row });
  }
  for (const [id, { node }] of rowCache) {
    if (nextRows.get(id)?.node !== node) node.remove();
  }
  let cursor = list.firstElementChild;
  for (const { node } of nextRows.values()) {
    if (node === cursor) cursor = cursor.nextElementSibling;
    else list.insertBefore(node, cursor);
  }
  rowCache = nextRows;
  element('search-results').textContent = query ? rows.length + (rows.length === 1 ? ' matching turn' : ' matching turns') : '';
  element('empty').textContent = !turns.length ? (selected ? 'No user prompts captured.' : '')
    : !rows.length ? 'No turns match the current filters.' : '';
  element('clear-filters').hidden = !turns.length || !!rows.length;
  updatePosition();
}

function appendMatch(node: HTMLElement, value: string, query: string) {
  const index = query ? value.toLowerCase().indexOf(query) : -1;
  if (index < 0) node.textContent = value;
  else renderMatch(node, { before: value.slice(0, index), match: value.slice(index, index + query.length), after: value.slice(index + query.length) });
}

function renderMatch(node: HTMLElement, parts: NonNullable<ReturnType<typeof excerptAt>>) {
  const mark = document.createElement('mark');
  mark.textContent = parts.match;
  node.append(parts.before, mark, parts.after);
}

function canJumpSection(message: Message, key: string): boolean {
  if (!target(message)) return false;
  return selected === live || !!live?.messages.find(candidate => candidate.id === message.id)?.sections?.some(section => section.key === key);
}

function note(value: string) {
  const paragraph = document.createElement('p');
  paragraph.className = 'study-note';
  paragraph.textContent = value;
  return paragraph;
}

function bookmarkButton(saved: Bookmark | undefined, label: string, key: string) {
  const control = button(saved ? '★' : '☆', () => {
    control.disabled = true;
    void setBookmark(key, !saved).finally(() => { control.disabled = false; });
  });
  control.setAttribute('aria-label', label);
  control.setAttribute('aria-pressed', String(!!saved));
  control.className = 'bookmark';
  control.dataset.color = saved?.color ?? '';
  control.title = saved ? 'Remove bookmark' : 'Bookmark turn';
  return control;
}

function clearManual() {
  manual.value = '';
  manual.hidden = true;
  element('manual-label').hidden = true;
}

function renderHistoryControls() {
  const hasLiveChat = !!live?.conversationId && !!live.messages.length;
  element('history-controls').hidden = source.value !== 'live' || !historyStatus.textContent;
  cancelHistory.hidden = !historyBusy;
  resumeHistory.hidden = !hasLiveChat || !historyState || !['paused', 'partial', 'cancelled', 'unavailable'].includes(historyState);
  rebuildHistory.disabled = !hasLiveChat || historyBusy;
}

function render() {
  const capture = source.value === 'export' ? imported : live;
  if (selected !== capture) {
    if (selected?.conversationId !== capture?.conversationId || selected?.source !== capture?.source) {
      searchText.clear();
      expandedSections.clear();
    }
    selected = capture;
    turns = pairTurns(selected?.messages ?? []);
    turnIndex.clear();
    for (const [index, turn] of turns.entries()) {
      for (const message of [turn.prompt, ...turn.answers]) turnIndex.set(message.id, { index, message });
    }
  }
  element<HTMLButtonElement>('save-chat').disabled = !live?.conversationId || !libraryRoute(route);
  for (const control of document.querySelectorAll<HTMLButtonElement>('[data-export]')) control.disabled = !capture?.messages.length;
  const title = element('capture-title');
  title.hidden = !selected;
  title.textContent = selected?.title ?? '';
  const coverage = element('coverage');
  const count = turns.length + (turns.length === 1 ? ' turn' : ' turns');
  coverage.textContent = selected
    ? selected.coverage.startsWith('Waiting') ? selected.coverage
      : count + (selected.source === 'export' ? ' · Imported'
        : selected.coverage.startsWith('Partial history') || selected.coverage.startsWith('The conversation changed') ? ' · Partial history' : '')
    : source.value === 'export' ? 'Choose a conversation and branch to capture.' : '';
  coverage.title = selected?.coverage ?? '';
  element('capture-help').hidden = !(selected?.source === 'live' && selected.conversationId && !turns.length && layoutCounts);
  element('capture-help-text').textContent = layoutCounts?.waitingForRoute
    ? 'Waiting for ChatGPT to finish switching conversations.'
    : 'Chat Outline connected to this chat. The last scan found no prompts.';
  renderHistoryControls();
  const binding = selected === live && live ? JSON.stringify([tabId, route]) : selected;
  if (binding !== handoffSource) {
    handoffSource = binding;
    chunkCapture = undefined;
  }
  if (view === 'handoff' && !chunkCapture) {
    chunkCapture = selected;
    chunks = selected ? chunkTranscript(selected.messages) : [];
    element('chunks').hidden = chunks.length < 2;
    element('chunk-instructions').textContent = chunks.length + ' chunks. Paste each request into ChatGPT, then paste the resulting summaries in order beneath the merge request.';
    element<HTMLButtonElement>('copy-request').textContent = chunks.length > 1 ? 'Copy full summary request' : 'Copy summary request';
    chunkSelect.replaceChildren(...chunks.map((_, i) => new Option('Chunk ' + (i + 1) + ' of ' + chunks.length, String(i))));
  }
  element<HTMLButtonElement>('copy-request').disabled = !chunkCapture?.messages.length;
  element<HTMLButtonElement>('refresh-handoff').disabled = selected === chunkCapture;
  element('handoff-capture').textContent = chunkCapture
    ? chunkCapture.title + ' · ' + chunkCapture.messages.length + ' captured messages. ' + chunkCapture.coverage +
      (selected !== chunkCapture ? ' The source has updated. Use latest capture to rebuild the requests.' : '')
    : 'Choose a capture above to build summary requests.';
  renderOutline();
}

async function reloadBookmarks() {
  const request = ++bookmarkRead;
  const current = await store.readDetails();
  if (request !== bookmarkRead) return;
  bookmarks = current;
  renderOutline();
}

function resetLive() {
  live = undefined;
  layoutCounts = undefined;
  scanSummary = '';
  historyBusy = false;
  historyState = undefined;
  expandedSections.clear();
  historyStatus.textContent = '';
  current = null;
  route = '';
  revision = 0;
}

async function connect() {
  const request = ++generation;
  window.clearTimeout(connectionTimer);
  port?.disconnect();
  port = undefined;
  pageReady = false;
  tabId = undefined;
  expectedRoute = undefined;
  resetLive();
  if (source.value === 'live') clearManual();
  connectionStatus.textContent = 'Connecting to the active tab…';
  log('panel: finding the active tab');
  feedback.textContent = '';
  render();
  try {
    const [tab] = await chrome.tabs.query({ active: true, ...(windowId === undefined ? { currentWindow: true } : { windowId }) });
    if (request !== generation) return;
    tabId = tab?.id;
    if (!isChatGPT(tab?.url) || tabId === undefined) {
      chatColorMode = null;
      renderTheme();
      log('panel: no accessible ChatGPT tab');
      connectionStatus.textContent = 'Open a conversation on chatgpt.com and allow site access for Chat Outline.';
      return;
    }
    log('panel: ChatGPT tab found; opening top-frame connection');
    const connection = chrome.tabs.connect(tabId, { name: PORT, frameId: 0 });
    port = connection;
    let incompatible = false;
    function rejectProtocol(reason: string) {
      if (incompatible) return;
      incompatible = true;
      pageReady = false;
      chatColorMode = null;
      renderTheme();
      window.clearTimeout(connectionTimer);
      resetLive();
      log('panel: ' + reason);
      connectionStatus.textContent = 'Chat Outline versions do not match. Reload the extension, then refresh this ChatGPT tab.';
      render();
    }
    connectionTimer = window.setTimeout(() => {
      if (request !== generation || live) return;
      log('panel: timed out waiting for the first page scan');
      connectionStatus.textContent = 'ChatGPT did not respond. Reload the ChatGPT tab, then refresh here.';
    }, 4000);
    connection.onDisconnect.addListener(() => {
      const noReceiver = !!chrome.runtime.lastError;
      if (request !== generation) return;
      window.clearTimeout(connectionTimer);
      port = undefined;
      pageReady = false;
      chatColorMode = null;
      renderTheme();
      resetLive();
      log(noReceiver ? 'panel: content script unavailable; reload the ChatGPT tab'
        : 'panel: page connection closed');
      if (source.value === 'live') clearManual();
      connectionStatus.textContent = 'Reload the ChatGPT tab, then choose Refresh / reconnect.';
      render();
    });
    connection.onMessage.addListener((event: PageEvent) => {
      if (request !== generation || incompatible) return;
      if (event.type === 'hello') {
        log('page: handshake received (' + event.pageKind + ', protocol ' + event.protocol + ')');
        if (event.protocol !== PORT_PROTOCOL) {
          rejectProtocol('page protocol ' + event.protocol + '; panel requires ' + PORT_PROTOCOL);
          return;
        }
        pageReady = true;
        return;
      }
      if (!pageReady) {
        rejectProtocol('page replied without a compatible handshake');
        return;
      }
      if (event.type === 'appearance') {
        chatColorMode = event.colorMode;
        renderTheme();
      } else if (event.type === 'snapshot') {
        if (expectedRoute && expectedRoute !== event.route) return;
        expectedRoute = undefined;
        window.clearTimeout(connectionTimer);
        if (route && route !== event.route && source.value === 'live') {
          historyBusy = false;
          historyState = undefined;
          historyStatus.textContent = '';
          clearManual();
          feedback.textContent = '';
        }
        live = event.capture;
        if (route !== event.route) layoutCounts = undefined;
        if (event.diagnostics) layoutCounts = event.diagnostics;
        route = event.route;
        revision = event.revision;
        current = event.current;
        const prompts = live.messages.filter(message => message.role === 'user').length;
        const summary = 'page: ' + (event.titleRead ? 'title received' : 'title missing') + '; ' +
          event.candidates + ' candidates, ' + prompts + ' prompts, ' +
          (live.messages.length - prompts) + ' replies' + (event.waiting ? '; waiting for the new thread' : '');
        if (summary !== scanSummary || event.diagnostics) {
          scanSummary = summary;
          log(summary);
        }
        connectionStatus.textContent = live.messages.length ? ''
          : live.conversationId ? '' : 'Open an existing ChatGPT conversation to see its outline.';
        render();
      } else if (event.type === 'history') {
        historyState = event.state;
        historyBusy = event.state === 'scanning';
        const messages = event.count + ' messages indexed';
        const status = {
          scanning: event.count ? 'Indexing · ' + messages : 'Loading earlier turns…',
          finished: '',
          partial: 'ChatGPT left gaps in the history.',
          cancelled: 'History scan paused.',
          paused: 'Indexing paused.',
          unavailable: 'Could not load the remaining history.',
        }[event.state];
        historyStatus.textContent = status;
        if (!historyBusy) log('page: history scan ' + event.state + '; ' + messages);
        renderHistoryControls();
        updatePosition();
      } else if (event.type === 'position' && event.revision === revision) {
        current = event.current;
        updatePosition();
      } else if (event.type === 'scanFailed') {
        window.clearTimeout(connectionTimer);
        log('page: scan failed during ' + event.stage);
        connectionStatus.textContent = 'Connected. The page scan failed.';
      } else if (event.type === 'jumpResult') {
        if (event.outcome === 'scroll requested') {
          log('page: jump requested; target top ' + event.before + 'px → ' + event.after + 'px');
        } else {
          log('page: jump rejected (' + event.outcome + ')');
          feedback.textContent = 'That message moved or is no longer loaded. Refresh or scroll to load it, then try again.';
        }
      }
    });
  } catch {
    if (request === generation) {
      log('panel: could not access the active tab or open its connection');
      connectionStatus.textContent = 'Unable to access the active tab. Choose Refresh / reconnect.';
    }
  }
}

function activateImport() {
  const entry = imports[conversation.selectedIndex];
  const head = branch.value;
  imported = undefined;
  element('import-status').textContent = '';
  if (entry && head) {
    try {
      imported = captureBranch(entry, head);
    } catch (error) {
      element('import-status').textContent = (error as Error).message;
    }
  }
  if (source.value === 'export') clearManual();
  feedback.textContent = '';
  render();
}

function selectConversation() {
  const entry = imports[conversation.selectedIndex];
  branch.replaceChildren();
  if (entry) {
    const head = entry.active ?? (entry.branches.length === 1 ? entry.branches[0] : '');
    if (!head) {
      const placeholder = new Option('Choose a branch', '');
      placeholder.disabled = true;
      branch.add(placeholder);
    }
    entry.branches.forEach(candidate => branch.add(new Option(branchLabel(entry, candidate), candidate)));
    branch.value = head ?? '';
  }
  activateImport();
}

async function loadFile(file: File | undefined) {
  const request = ++fileGeneration;
  if (!file) return;
  element('import-status').textContent = 'Reading export…';
  try {
    const entries = parseExport(await file.text());
    if (request !== fileGeneration) return;
    imports = entries;
    conversation.replaceChildren(...entries.map(entry => new Option(entry.title)));
    element('import-controls').hidden = false;
    source.options[1]!.disabled = false;
    source.value = 'export';
    selectConversation();
  } catch (error) {
    if (request === fileGeneration) element('import-status').textContent = (error as Error).message;
  }
}

async function copy(value: string, success: string): Promise<boolean> {
  clearManual();
  try {
    await navigator.clipboard.writeText(value);
    feedback.textContent = success;
    return true;
  } catch {
    feedback.textContent = 'Clipboard access failed. The text is ready for manual copying.';
    manual.value = value;
    manual.hidden = false;
    element('manual-label').hidden = false;
    manual.focus();
    manual.select();
    return false;
  }
}

function save(value: string, filename: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([value], { type: type + ';charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 20_000);
  feedback.textContent = 'Download requested.';
}

for (const control of document.querySelectorAll<HTMLButtonElement>('[data-view]')) {
  control.onclick = () => {
    view = control.dataset.view!;
    showSettings(false);
    feedback.textContent = '';
    clearManual();
    for (const candidate of document.querySelectorAll<HTMLButtonElement>('[data-view]')) {
      const active = candidate === control;
      candidate.setAttribute('aria-pressed', String(active));
      element(candidate.dataset.view!).hidden = !active;
    }
    render();
  };
}

for (const direction of navigation) element(direction).onclick = () => go(direction);
function clearFilters() {
  onlyBookmarks.checked = false;
  filter.value = '';
  recent.value = '0';
  searchScope.value = 'all';
  renderOutline();
}
element('clear-filters').onclick = () => {
  clearFilters();
  filter.focus();
};
element('reveal').onclick = () => {
  const index = activeTurn();
  if (index < 0) return;
  let row = list.querySelector('[aria-current=true]');
  if (!row) {
    clearFilters();
    row = list.querySelector('[aria-current=true]');
  }
  row?.scrollIntoView({ block: 'nearest' });
};
document.addEventListener('keydown', event => {
  if (view !== 'outline' || dialog.open) return;
  const focused = event.target as HTMLElement;
  const editable = focused.closest('input, select, textarea, [contenteditable]');
  const unmodified = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
  if (unmodified && event.key === '/' && !editable && !focused.closest('#source-settings')) {
    event.preventDefault();
    filter.focus();
    return;
  }
  if (unmodified && (focused === filter || focused.matches('[data-search-result]'))) {
    if (event.key === 'Escape' && filter.value) {
      event.preventDefault();
      filter.value = '';
      renderOutline();
      filter.focus();
    } else if (filter.value && (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' && focused === filter)) {
      const results = Array.from(list.querySelectorAll<HTMLButtonElement>('[data-search-result]:not(:disabled)'))
        .filter(result => !result.closest('details:not([open])'));
      if (!results.length) return;
      event.preventDefault();
      if (event.key === 'Enter') results[0]!.click();
      else {
        const index = results.indexOf(focused as HTMLButtonElement);
        const next = event.key === 'ArrowDown' ? index + 1 : index === -1 ? results.length - 1 : index - 1;
        (results[next] ?? filter).focus();
      }
    }
    return;
  }
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || editable) return;
  const direction = event.key === 'ArrowUp' ? 'previous' : event.key === 'ArrowDown' ? 'next' : null;
  if (direction) {
    event.preventDefault();
    go(direction);
  }
});

function checkConnection() {
  if (historyBusy) {
    feedback.textContent = 'Wait for the history scan or cancel it first.';
    return;
  }
  if (!port || !pageReady) { void connect(); return; }
  feedback.textContent = '';
  log('panel: requested a fresh page scan');
  try {
    port.postMessage({ refresh: true });
    window.clearTimeout(connectionTimer);
    connectionTimer = window.setTimeout(() => {
      log('panel: fresh scan did not respond');
      connectionStatus.textContent = 'No scan response. Reload the ChatGPT tab and try again.';
    }, 4000);
  }
  catch { void connect(); }
}
element('refresh').onclick = checkConnection;
element('run-check').onclick = checkConnection;
element('rescan-empty').onclick = checkConnection;
function requestHistory(type: 'loadHistory' | 'cancelHistory') {
  if (!port || !pageReady) return;
  try {
    port.postMessage({ type });
  } catch {
    feedback.textContent = 'The connection changed. Refresh and try again.';
  }
}
rebuildHistory.onclick = () => {
  if (source.value !== 'live') {
    source.value = 'live';
    render();
  }
  requestHistory('loadHistory');
};
cancelHistory.onclick = () => requestHistory('cancelHistory');
resumeHistory.onclick = () => requestHistory('loadHistory');
function showSettings(open: boolean) {
  settings.hidden = !open;
  settingsToggle.setAttribute('aria-expanded', String(open));
}
settingsToggle.onclick = () => showSettings(settings.hidden);

function renderTheme() {
  const mode = theme === 'chatgpt' ? chatColorMode ?? (systemTheme.matches ? 'dark' : 'light') : theme;
  if (document.documentElement.dataset.theme !== mode) document.documentElement.dataset.theme = mode;
}

function applyTheme(value: unknown) {
  theme = value === 'light' || value === 'dark' ? value : 'chatgpt';
  renderTheme();
  for (const radio of themeRadios) radio.checked = radio.value === theme;
}

for (const radio of themeRadios) {
  radio.onchange = () => {
    if (!radio.checked) return;
    themeChanged = true;
    applyTheme(radio.value);
    void chrome.storage.local.set({ [themeKey]: theme }).catch(() => {
      feedback.textContent = 'Could not save your appearance preference.';
    });
  };
}
systemTheme.addEventListener('change', renderTheme);

element('open-log').onclick = () => {
  showSettings(true);
  logSection.open = true;
  logSection.scrollIntoView({ block: 'center' });
  element('run-check').focus();
};
element('copy-log').onclick = async () => {
  try {
    await navigator.clipboard.writeText(logField.value);
    element('log-feedback').textContent = 'Connection log copied.';
  } catch {
    logField.focus();
    logField.select();
    element('log-feedback').textContent = 'Clipboard unavailable. Copy the selected log text.';
  }
};
element<HTMLInputElement>('file').onchange = event => {
  const input = event.currentTarget as HTMLInputElement;
  void loadFile(input.files?.[0]);
  input.value = '';
};
source.onchange = () => { clearManual(); feedback.textContent = ''; render(); };
conversation.onchange = selectConversation;
branch.onchange = activateImport;
filter.oninput = renderOutline;
onlyBookmarks.onchange = renderOutline;
searchScope.onchange = renderOutline;
recent.onchange = renderOutline;

const dialog = element<HTMLDialogElement>('item-dialog');
const itemLabel = element<HTMLInputElement>('item-label');
const itemNote = element<HTMLTextAreaElement>('item-note');
const itemColor = element<HTMLSelectElement>('item-color');
const itemFeedback = element('item-feedback');
const removeItem = element<HTMLButtonElement>('remove-item');
const saveItem = element<HTMLButtonElement>('save-item');
const reusable = element<HTMLButtonElement>('save-prompt');
let openItem: { key?: string; text: string; prompt?: Message; conversationId?: string | null } | undefined;

function itemButton(message: Message, section: NonNullable<Message['sections']>[number] | undefined, label: string) {
  const control = button('···', () => {
    const fresh = turnIndex.get(message.id)?.message ?? message;
    const key = selected && bookmarkKey(selected, fresh, section?.key);
    const saved = key ? bookmarks.get(key) : undefined;
    const itemText = section?.title ?? fresh.text;
    openItem = { key, text: itemText, prompt: fresh.role === 'user' ? fresh : undefined, conversationId: selected?.conversationId };
    element('item-heading').textContent = section ? 'Section options' : fresh.role === 'user' ? 'Prompt options' : 'Answer options';
    element('item-preview').textContent = itemText.trim().replace(/\s+/g, ' ').slice(0, 180);
    element('copy-item').textContent = section ? 'Copy heading' : 'Copy text';
    element('annotation-fields').hidden = !key;
    reusable.hidden = fresh.role !== 'user' || !fresh.text.trim();
    itemLabel.value = saved?.label ?? '';
    itemNote.value = saved?.note ?? '';
    itemColor.value = saved?.color ?? '';
    itemFeedback.textContent = '';
    removeItem.hidden = !saved;
    dialog.showModal();
  });
  control.className = 'item-options';
  control.setAttribute('aria-label', label);
  control.title = label;
  return control;
}

element('close-item').onclick = () => dialog.close();
dialog.onclose = () => { openItem = undefined; };
element('copy-item').onclick = () => {
  const text = openItem?.text;
  if (!text) return;
  dialog.close();
  void copy(text, 'Copied.');
};
async function updateItem(value: Bookmark | false) {
  const item = openItem;
  if (!item?.key) return;
  removeItem.disabled = saveItem.disabled = true;
  try {
    await store.set(item.key, value);
    if (openItem === item && dialog.open) dialog.close();
  } catch {
    itemFeedback.textContent = 'Could not update this bookmark. Try again.';
  } finally {
    removeItem.disabled = saveItem.disabled = false;
  }
}
element<HTMLFormElement>('item-form').onsubmit = event => {
  event.preventDefault();
  const color = itemColor.value;
  void updateItem({ label: itemLabel.value.trim(), note: itemNote.value.trim(),
    color: Object.hasOwn(bookmarkColors, color) ? color as keyof typeof bookmarkColors : undefined });
};
removeItem.onclick = () => { void updateItem(false); };

const collection = element<HTMLInputElement>('collection');
const libraryCollection = element<HTMLSelectElement>('library-collection');
const libraryPanel = element<HTMLDetailsElement>('library');

async function saveLibrary(key: string, item: LibraryItem, status: HTMLElement) {
  try {
    await chrome.storage.local.set({ [key]: item });
    status.textContent = item.kind === 'chat' ? 'Chat saved to the study library.' : 'Prompt saved to the study library.';
  } catch {
    status.textContent = 'Could not save to the study library.';
  }
}

reusable.onclick = () => {
  const item = openItem;
  if (!item?.prompt) return;
  const key = item.conversationId && item.prompt.stable ? JSON.stringify([item.conversationId, item.prompt.id]) : crypto.randomUUID();
  void saveLibrary(libraryPrefix + 'prompt:' + key, {
    kind: 'prompt', text: item.text, label: (itemLabel.value.trim() || item.text.trim().replace(/\s+/g, ' ')).slice(0, 90),
    collection: collection.value.trim(),
  }, itemFeedback);
};
element('save-chat').onclick = () => {
  if (!live?.conversationId || !libraryRoute(route)) return;
  void saveLibrary(libraryPrefix + 'chat:' + live.conversationId, { kind: 'chat', route,
    label: live.title, collection: collection.value.trim() }, element('library-status'));
};

function renderLibrary() {
  const active = libraryCollection.value;
  const names = [...new Set(library.map(([, item]) => item.collection).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  libraryCollection.replaceChildren(new Option('All collections', ''), ...names.map(name => new Option(name, name)));
  libraryCollection.value = names.includes(active) ? active : '';
  for (const kind of ['chat', 'prompt'] as const) {
    const group = element(kind === 'chat' ? 'saved-chats' : 'saved-prompts');
    const heading = document.createElement('h3');
    heading.textContent = kind === 'chat' ? 'Conversations' : 'Reusable prompts';
    const entries = library.filter(([, item]) => item.kind === kind && (!libraryCollection.value || item.collection === libraryCollection.value));
    const rows = entries.map(([key, item]) => {
      const row = document.createElement('div');
      row.className = 'library-row';
      const open = button(item.label, () => {
        if (item.kind === 'prompt') void copy(item.text, 'Reusable prompt copied.');
        else void chrome.tabs.create({ url: 'https://chatgpt.com' + item.route, ...(windowId === undefined ? {} : { windowId }) })
          .catch(() => { feedback.textContent = 'Could not open this conversation.'; });
      });
      open.title = item.kind === 'chat' ? 'Open conversation' : 'Copy reusable prompt';
      const remove = button('×', () => {
        void chrome.storage.local.remove(key).catch(() => { element('library-status').textContent = 'Could not remove this saved item.'; });
      });
      remove.setAttribute('aria-label', 'Remove ' + item.label);
      row.append(open, remove);
      return row;
    });
    const empty = document.createElement('p');
    empty.textContent = kind === 'chat' ? 'No saved chats here.' : 'Save a prompt from its options menu.';
    group.replaceChildren(heading, ...(rows.length ? rows : [empty]));
  }
}

async function reloadLibrary() {
  const request = ++libraryRead;
  try {
    const entries = await chrome.storage.local.get(null);
    if (request !== libraryRead) return;
    library = libraryItems(entries);
    renderLibrary();
  } catch {
    element('library-status').textContent = 'Could not load the study library.';
  }
}
libraryPanel.ontoggle = () => { if (libraryPanel.open) void reloadLibrary(); };
libraryCollection.onchange = renderLibrary;

for (const control of document.querySelectorAll<HTMLButtonElement>('[data-export]')) {
  control.onclick = () => {
    if (!selected?.messages.length) return;
    const format = control.dataset.export as ExportFormat;
    const markedOnly = element<HTMLInputElement>('export-saved').checked;
    const capture = selected;
    const messages = markedOnly ? turns.filter(turn => [turn.prompt, ...turn.answers].some(message => [undefined, ...(message.sections ?? []).map(section => section.key)]
      .some(section => bookmarks.has(bookmarkKey(capture, message, section) ?? '')))).flatMap(turn => [turn.prompt, ...turn.answers]) : capture.messages;
    if (!messages.length) {
      feedback.textContent = 'Bookmark a turn or section before exporting bookmarked turns.';
      return;
    }
    const payload = { ...capture, messages, coverage: markedOnly ? 'Bookmarked turns only. ' + capture.coverage : capture.coverage };
    save(exportCapture(payload, format), exportFilename(capture.title, format), exportTypes[format]);
  };
}

element('refresh-handoff').onclick = () => {
  chunkCapture = undefined;
  clearManual();
  feedback.textContent = '';
  render();
};
element('copy-request').onclick = () => { if (chunkCapture) void copy(summaryRequest(chunkCapture), 'Summary request copied.'); };
element('copy-chunk').onclick = () => {
  const index = chunkSelect.selectedIndex;
  if (chunkCapture && index >= 0) void copy(chunkRequest(chunkCapture, chunks, index), 'Chunk ' + (index + 1) + ' copied.');
};
element('copy-merge').onclick = () => { if (chunkCapture) void copy(mergeRequest(chunkCapture, chunks.length), 'Merge request copied.'); };
const copyOpen = element<HTMLButtonElement>('copy-open');
const saveBrief = element<HTMLButtonElement>('save-brief');
function updateBrief() {
  copyOpen.disabled = saveBrief.disabled = !brief.value.trim();
}
brief.oninput = updateBrief;
copyOpen.onclick = async () => {
  if (!brief.value.trim() || !(await copy(brief.value, 'Brief copied. Opening a fresh chat…'))) return;
  try {
    await chrome.tabs.create({ url: 'https://chatgpt.com/', ...(windowId === undefined ? {} : { windowId }) });
    feedback.textContent = 'Brief copied. Paste it into the new chat when ready.';
  } catch {
    feedback.textContent = 'Brief copied. Open chatgpt.com in a new tab and paste it there.';
  }
};
saveBrief.onclick = () => { if (brief.value.trim()) save(brief.value, 'chat-outline-brief.txt'); };

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes[themeKey]) {
    themeChanged = true;
    applyTheme(changes[themeKey].newValue);
  }
  if (Object.keys(changes).some(key => key.startsWith('bookmark:'))) void reloadBookmarks().catch(showBookmarkError);
  if (libraryPanel.open && Object.keys(changes).some(key => key.startsWith(libraryPrefix))) void reloadLibrary();
});
chrome.tabs.onActivated.addListener(event => {
  if (windowId === undefined || event.windowId === windowId) void connect();
});
chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (id !== tabId) return;
  if (change.status === 'complete' || (change.url && !isChatGPT(tab.url))) { void connect(); return; }
  if (!change.url || !port || !pageReady) return;
  const nextRoute = new URL(change.url).pathname;
  if (route === nextRoute) return;
  expectedRoute = nextRoute;
  resetLive();
  connectionStatus.textContent = 'Waiting for the new conversation to load.';
  if (source.value === 'live') clearManual();
  render();
  try { port.postMessage({ refresh: true }); }
  catch { void connect(); }
});
chrome.tabs.onRemoved.addListener(id => { if (id === tabId) void connect(); });

function showBookmarkError() { feedback.textContent = 'Local bookmarks are unavailable. Try reopening the side panel.'; }
applyTheme('chatgpt');
void chrome.storage.local.get(themeKey).then(values => {
  if (!themeChanged) applyTheme(values[themeKey]);
}).catch(() => { /* Match ChatGPT remains selected if storage is unavailable. */ });
element('build-version').textContent = 'v' + buildVersion;
log('panel: opened');
updateBrief();
render();
void reloadBookmarks().catch(showBookmarkError);
void chrome.windows.getCurrent().then(window => { windowId = window.id; }).finally(connect);
