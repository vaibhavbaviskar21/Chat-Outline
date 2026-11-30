import type { Capture, Message } from './model';

const messageIndexes = new WeakMap<Capture, Map<string, Message>>();

export function matchingTarget(selected: Capture, message: Message, live: Capture | undefined): string | undefined {
  if (selected === live) return message.id;
  if (!message.stable || !selected.conversationId || selected.conversationId !== live?.conversationId) return;
  let index = messageIndexes.get(live);
  if (!index) {
    index = new Map(live.messages.map(candidate => [candidate.id, candidate]));
    messageIndexes.set(live, index);
  }
  const candidate = index.get(message.id);
  return candidate?.stable && candidate.role === message.role ? candidate.id : undefined;
}

export function bookmarkKey(capture: Capture, message: Message, section?: string): string | undefined {
  if (!capture.conversationId || !message.stable) return;
  return 'bookmark:' + JSON.stringify(section === undefined
    ? [capture.conversationId, message.id] : [capture.conversationId, message.id, section]);
}

export const bookmarkColors = { violet: 'Violet', teal: 'Teal', amber: 'Amber' } as const;
export interface Bookmark { label: string; note: string; color?: keyof typeof bookmarkColors }

export class Bookmarks {
  constructor(private storage: Pick<chrome.storage.StorageArea, 'get' | 'set' | 'remove'>) {}

  async read(): Promise<Set<string>> {
    return new Set((await this.readDetails()).keys());
  }

  async readDetails(): Promise<Map<string, Bookmark>> {
    const entries = await this.storage.get(null);
    const result = new Map<string, Bookmark>();
    for (const [key, value] of Object.entries(entries)) {
      if (!key.startsWith('bookmark:')) continue;
      if (value === true) result.set(key, { label: '', note: '' });
      else if (typeof value?.label === 'string' && typeof value?.note === 'string') result.set(key, value);
    }
    return result;
  }

  async set(key: string, enabled: boolean | Bookmark): Promise<void> {
    if (enabled) await this.storage.set({ [key]: enabled });
    else await this.storage.remove(key);
  }
}
