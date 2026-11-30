import type { ChatGPTAdapter } from './chatgpt';
import type { Message } from './model';

interface Entry {
  message: Message;
  offset: number;
}

export class HistoryIndex {
  private entries: Entry[] = [];
  private positions = new Map<string, number>();
  private snapshot: Message[] | undefined;
  revision = 0;
  gaps = false;

  private updatePositions(start: number, end: number) {
    for (let index = start; index < end; index++) this.positions.set(this.entries[index]!.message.id, index);
  }

  private changed() {
    this.snapshot = undefined;
    this.revision++;
  }

  private append(window: Entry[]) {
    const start = this.entries.length;
    this.entries.push(...window);
    this.updatePositions(start, this.entries.length);
    this.changed();
  }

  private followsTail(entry: Entry): boolean {
    return entry.message.role === 'user' && entry.offset > this.entries.at(-1)!.offset;
  }

  add(window: Entry[], mode: 'strict' | 'walk' | 'live' = 'strict'): boolean {
    if (!window.length) return true;
    if (!this.entries.length) {
      this.append(window);
      return true;
    }
    const overlap = window.flatMap(({ message }, index) => this.positions.has(message.id) ? [index] : []);
    const first = overlap[0];
    const last = overlap.at(-1);
    if (first === undefined || last === undefined) {
      if (mode === 'strict') return false;
      // A newly submitted prompt can mount beyond the indexed tail with no overlap.
      // A detached window elsewhere cannot prove that the older index is stale.
      if (mode === 'live' && !this.followsTail(window[0]!)) return true;
      if (mode === 'walk') this.gaps = true;
      this.append(window);
      return true;
    }
    const start = this.positions.get(window[first]!.message.id)!;
    let updated = first > 0 || last < window.length - 1;
    for (let index = first; index <= last; index++) {
      // A different message or ordering between shared IDs can identify a changed branch.
      const previous = this.entries[start + index - first]?.message;
      const next = window[index]!.message;
      if (previous?.id !== next.id || previous.role !== next.role) return false;
      updated ||= previous.text !== next.text ||
        (previous.sections !== next.sections && JSON.stringify(previous.sections) !== JSON.stringify(next.sections));
    }
    const end = start + last - first + 1;
    const extendsPastOverlap = last < window.length - 1 && end < this.entries.length;
    if (first > 0 && start > 0) return false;
    if (extendsPastOverlap) {
      if (mode !== 'live') return false;
      const next = window[last + 1]!;
      if (this.followsTail(next)) {
        // ChatGPT may keep the previous prompt mounted without its reply.
        this.add(window.slice(0, last + 1));
        this.append(window.slice(last + 1));
        return true;
      }
      // A final reply can get a real ID after streaming or be replaced by regeneration.
      if (this.entries.slice(end).some(({ message }) => message.stable &&
        (next.message.role !== 'assistant' || message.role !== 'assistant'))) return false;
    }
    const removed = extendsPastOverlap ? this.entries.length - start : end - start;
    for (let index = end; index < start + removed; index++) this.positions.delete(this.entries[index]!.message.id);
    this.entries.splice(start, removed, ...window);
    this.updatePositions(start, first > 0 ? this.entries.length : start + window.length);
    if (updated) this.changed();
    return true;
  }

  include(other: HistoryIndex): boolean {
    return this.add(other.entries);
  }

  get count() { return this.entries.length; }

  messages(): Message[] {
    return this.snapshot ??= this.entries.map(({ message }, order) => ({ ...message, order }));
  }

  find(id: string): Entry | undefined {
    const position = this.positions.get(id);
    return position === undefined ? undefined : this.entries[position];
  }

  position(id: string): number {
    return this.positions.get(id) ?? -1;
  }
}

const SETTLE_MS = 150;
const MAX_STEPS = 1200;

function pause(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise(resolve => {
    const done = () => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = window.setTimeout(done, SETTLE_MS);
    signal.addEventListener('abort', done, { once: true });
  });
}

function go(scroll: Element, top: number) {
  scroll.scrollTo({ top, behavior: 'instant' });
}

function viewportTop(scroll: Element): number {
  return scroll === document.scrollingElement ? 0 : scroll.getBoundingClientRect().top;
}

export function visibleEntries(adapter: ChatGPTAdapter, scroll: Element): Entry[] {
  const top = viewportTop(scroll);
  return adapter.targets.map(({ message, box }) => ({
    message, offset: scroll.scrollTop + box.getBoundingClientRect().top - top,
  }));
}

function readWindow(adapter: ChatGPTAdapter, scroll: Element): Entry[] {
  adapter.rescan();
  adapter.read();
  return visibleEntries(adapter, scroll);
}

export async function walkHistory(adapter: ChatGPTAdapter, scroll: Element, signal: AbortSignal,
  progress: (messages: number) => void): Promise<{ index: HistoryIndex; finished: boolean }> {
  const index = new HistoryIndex();
  const route = location.pathname;
  const startingTop = scroll.scrollTop;
  const originalId = adapter.current();
  const original = adapter.targets.find(target => target.message.id === originalId);
  const originalTop = original?.box.getBoundingClientRect().top;
  let topConfirmed = false;

  try {
    let previous = '';
    let topRounds = 0;
    // ChatGPT can prepend history and re-anchor the viewport when it reaches the start.
    for (let attempt = 0; attempt < 8 && !signal.aborted && location.pathname === route; attempt++) {
      go(scroll, 0);
      await pause(signal);
      if (signal.aborted || location.pathname !== route) break;
      const batch = readWindow(adapter, scroll);
      const signature = batch[0]?.message.id + ':' + scroll.scrollHeight;
      topRounds = scroll.scrollTop <= 2 && batch.length && signature === previous ? topRounds + 1 : 0;
      if (topRounds >= 2) {
        topConfirmed = true;
        break;
      }
      previous = signature;
    }

    let bottomRounds = 0;
    let previousBottomHeight = -1;
    let stuck = 0;
    for (let step = 0; step < MAX_STEPS && !signal.aborted && location.pathname === route; step++) {
      const batch = readWindow(adapter, scroll);
      if (!index.add(batch, 'walk')) return { index: new HistoryIndex(), finished: false };
      if (!batch.length) index.gaps = true;
      if (step % 5 === 0) progress(index.count);
      const end = scroll.scrollHeight - scroll.clientHeight;
      if (scroll.scrollTop >= end - 2) {
        bottomRounds = previousBottomHeight === scroll.scrollHeight ? bottomRounds + 1 : 0;
        previousBottomHeight = scroll.scrollHeight;
        if (bottomRounds >= 2) return { index, finished: topConfirmed && !index.gaps };
      } else {
        bottomRounds = 0;
        const before = scroll.scrollTop;
        go(scroll, Math.min(end, before + Math.max(1, scroll.clientHeight * .72)));
        stuck = scroll.scrollTop <= before ? stuck + 1 : 0;
        if (stuck >= 3) break;
      }
      await pause(signal);
    }
    return { index, finished: false };
  } finally {
    if (location.pathname === route && scroll.isConnected && signal.reason !== 'manual input') {
      go(scroll, startingTop);
      // Give the window a chance to remount, then correct for layout changes using the old message.
      if (!signal.aborted && original && originalTop !== undefined) {
        await pause(signal);
        readWindow(adapter, scroll);
        const restored = adapter.targets.find(target => target.message.id === original.message.id);
        if (restored) go(scroll, scroll.scrollTop + restored.box.getBoundingClientRect().top - originalTop);
      }
    }
  }
}

export async function seekHistory(adapter: ChatGPTAdapter, scroll: Element, index: HistoryIndex,
  id: string, signal: AbortSignal): Promise<boolean> {
  const entry = index.find(id);
  if (!entry) return false;
  const route = location.pathname;
  const start = scroll.scrollTop;
  let found = false;
  try {
    go(scroll, entry.offset);
    const wanted = index.position(id);
    for (let step = 0; step < 15 && !signal.aborted; step++) {
      await pause(signal);
      if (signal.aborted || location.pathname !== route) break;
      const entries = readWindow(adapter, scroll);
      if (adapter.jump(id)) return (found = true);
      const known = entries.map(({ message }) => index.position(message.id)).filter(position => position >= 0);
      if (!known.length) continue;
      if (wanted >= known[0]! && wanted <= known.at(-1)!) break;
      const direction = wanted < known[0]! ? -1 : 1;
      const before = scroll.scrollTop;
      go(scroll, before + direction * scroll.clientHeight * .7);
      if (Math.abs(scroll.scrollTop - before) < 1) break;
    }
    return false;
  } finally {
    if (!found && location.pathname === route && scroll.isConnected && signal.reason !== 'manual input') go(scroll, start);
  }
}
