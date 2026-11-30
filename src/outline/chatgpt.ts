import { conversationId, type AnswerSection, type Capture, type Message, type Role } from './model';

const ROLE = '[data-message-author-role="user"], [data-message-author-role="assistant"]';
const TIMELINE = '[data-app-action-timeline-scroll][role="region"]';
const SELECTION_ROOT = '[data-chatgpt-conversation-selection-target]';
const CONVERSATION_ROOT = '[data-thread-find-target="conversation"], ' + SELECTION_ROOT;
const THREAD = CONVERSATION_ROOT + ', [data-thread-user-message-navigation-content], #thread, ' + TIMELINE;
const USER_UNIT = '[data-chatgpt-search-unit-key$=":user"], [data-content-search-unit-key$=":user"]';
const ASSISTANT_UNIT = '[data-chatgpt-search-unit-key$=":assistant"], [data-content-search-unit-key$=":assistant"]';
const UNIT = USER_UNIT + ', ' + ASSISTANT_UNIT;
const USER_BUBBLE = '[data-user-message-bubble]:not([data-user-message-bubble="false"])';
const ASSISTANT_BODY = ':is([data-markdown-text-style="assistant-message"], [data-response-body])';
const SELECTION_ID = '[data-chatgpt-selection-message-id]';
const ASSISTANT_MESSAGE = `${SELECTION_ID}${ASSISTANT_BODY}, ${SELECTION_ID}:has(${ASSISTANT_BODY})`;
const BODY = USER_BUBBLE + ', ' + ASSISTANT_BODY;
const FALLBACK = '[data-testid^="conversation-turn-"][data-turn], .user-turn, .agent-turn';
const IDENTIFIED = ROLE + ', ' + ASSISTANT_MESSAGE;
const CANDIDATE = [IDENTIFIED, UNIT, BODY, FALLBACK].join(', ');
const HIDDEN = '[hidden], [inert], [aria-hidden="true"]';
const ATTACHMENT = '[data-testid*="attachment"], [data-testid*="file-upload"], [data-testid*="file-pill"], [data-testid*="file-card"], img, video, audio, iframe';
const OMIT = 'button, svg, script, style, .sr-only, h4[data-conversation-role]';

export const OBSERVED_ATTRIBUTES = [
  'hidden', 'inert', 'aria-hidden', 'class', 'style', 'id', 'role', 'data-testid',
  'data-message-id', 'data-message-author-role', 'data-turn',
  'data-thread-find-target', 'data-thread-user-message-navigation-content', 'data-chatgpt-conversation-selection-target',
  'data-app-action-timeline-scroll', 'data-response-body', 'data-test-id',
  'data-chatgpt-search-unit-key', 'data-content-search-unit-key', 'data-chatgpt-search-message-ids',
  'data-chatgpt-selection-message-id', 'data-user-message-bubble', 'data-markdown-text-style',
];

function layoutElement(element: HTMLElement): HTMLElement | undefined {
  if (element.closest(HIDDEN)) return;
  const { display, visibility } = getComputedStyle(element);
  if (visibility === 'hidden' || visibility === 'collapse') return;
  if (element.getClientRects().length) return element;
  if (display === 'contents') {
    for (const child of element.children) {
      if (!(child instanceof HTMLElement)) continue;
      const box = layoutElement(child);
      if (box) return box;
    }
  }
}

function messageRole(element: HTMLElement): Role | undefined {
  const explicit = element.dataset.messageAuthorRole ?? element.dataset.turn;
  if (explicit === 'user' || explicit === 'assistant') return explicit;
  if (element.matches(USER_UNIT + ', ' + USER_BUBBLE + ', .user-turn')) return 'user';
  if (element.matches(ASSISTANT_UNIT + ', ' + ASSISTANT_MESSAGE + ', ' + ASSISTANT_BODY + ', .agent-turn')) return 'assistant';
}

function singleId(ids: Iterable<string | undefined>): string | undefined {
  const distinct = new Set(Array.from(ids, id => id?.trim()).filter(Boolean));
  if (distinct.size === 1) return distinct.values().next().value;
}

function belongsToConversation(element: HTMLElement, scopedId?: string): boolean {
  if (!scopedId) return true;
  const owner = element.closest<HTMLElement>(SELECTION_ROOT)?.dataset.chatgptConversationSelectionTarget;
  return !owner || owner === scopedId || owner === 'true';
}

function activeRoot(): { root: ParentNode; scopedId?: string } {
  const id = conversationId(location.href);
  const roots = Array.from(document.querySelectorAll<HTMLElement>(THREAD));
  const named = id ? roots.filter(el => el.dataset.chatgptConversationSelectionTarget === id && layoutElement(el)) : [];
  const scopedId = named.length ? id ?? undefined : undefined;
  const hasMessages = (el: HTMLElement) => layoutElement(el) && Array.from(el.querySelectorAll<HTMLElement>(CANDIDATE))
    .some(candidate => belongsToConversation(candidate, scopedId) && messageRole(candidate) && layoutElement(candidate));
  const root = named.find(hasMessages) ??
    roots.find(el => el.matches(TIMELINE) && hasMessages(el)) ??
    roots.find(hasMessages) ??
    Array.from(document.querySelectorAll<HTMLElement>('main, [role="main"]')).find(hasMessages) ??
    named[0] ?? roots.find(el => layoutElement(el)) ??
    document.querySelector('main, [role="main"]') ?? document.body;
  return { root, scopedId };
}

function serialize(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (!(node instanceof Element)) return '';
  if (node.matches(HIDDEN)) return '';
  if (node.matches(ATTACHMENT)) return '\n[Attachment contents unavailable]\n';
  if (node.matches(OMIT)) return '';
  if (node.matches('.katex')) {
    const tex = node.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
    if (tex) return '$' + tex + '$';
  }
  if (node.tagName === 'BR') return '\n';
  if (node.tagName === 'PRE') {
    const code = node.querySelector('code') ?? node;
    const language = code.className.match(/(?:^|\s)language-([\w+-]+)/)?.[1] ?? '';
    const raw = code.textContent ?? '';
    let fenceLength = 3;
    for (const run of raw.matchAll(/`+/g)) fenceLength = Math.max(fenceLength, run[0].length + 1);
    const fence = '`'.repeat(fenceLength);
    return '\n\n' + fence + language + '\n' + raw + '\n' + fence + '\n\n';
  }
  const text = Array.from(node.childNodes, serialize).join('');
  if (node.matches('code')) return '`' + text + '`';
  if (node.matches('li')) {
    const parent = node.parentElement;
    const prefix = parent?.tagName === 'OL' ? (Array.from(parent.children).indexOf(node) + 1) + '. ' : '- ';
    return '\n' + prefix + text.trim();
  }
  if (node.matches('p, div, section, article, blockquote, ol, ul, h1, h2, h3, h4, table, tr')) return '\n' + text + '\n';
  if (node.matches('td, th')) return text + ' | ';
  return text;
}

interface Target {
  message: Message;
  element: HTMLElement;
  box: HTMLElement;
}

interface SectionTarget {
  section: AnswerSection;
  element: HTMLElement;
}

const HEADING = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
const QUESTION = /^(?:question\s*|q\s*\.?\s*)\d+\b|^\d{1,3}[.)]\s+/i;
const EXAM_INSTRUCTION = /^(?:what|why|how|when|which|who|define|explain|compare|differentiate|describe|derive|prove|solve|calculate|write|state|list|discuss)\b/i;

function sectionTargets(message: HTMLElement): SectionTarget[] {
  const result: SectionTarget[] = [];
  const occurrences = new Map<string, number>();
  for (const element of message.querySelectorAll<HTMLElement>(HEADING + ', p, li')) {
    if (element.closest(HIDDEN + ', ' + OMIT + ', pre, code, nav')) continue;
    const heading = element.matches(HEADING);
    if (!heading && element.parentElement?.closest('li, ' + HEADING)) continue;
    const item = element instanceof HTMLLIElement;
    if (item && element.querySelector(HEADING)) continue;
    const lead = item ? element.querySelector(':scope > :is(p, strong, b)') ?? element : element;
    const label = lead.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    if (!label || label.length > 200) continue;
    const ordered = item && element.parentElement instanceof HTMLOListElement;
    const isQuestion = QUESTION.test(label) ||
      (ordered && (label.endsWith('?') || EXAM_INSTRUCTION.test(label) || lead.matches('strong, b')));
    if (!heading && !isQuestion) continue;
    let title = label;
    if (ordered && !QUESTION.test(label)) {
      const parent = element.parentElement as HTMLOListElement;
      const index = Array.from(parent.children).indexOf(element);
      const start = parent.reversed && !parent.hasAttribute('start') ? parent.children.length : parent.start;
      const number = element.hasAttribute('value') ? element.value : start + index * (parent.reversed ? -1 : 1);
      title = number + '. ' + label;
    }
    const occurrence = (occurrences.get(title) ?? 0) + 1;
    occurrences.set(title, occurrence);
    result.push({ section: { key: title + ':' + occurrence, title }, element });
  }
  return result;
}

const temporary = new WeakMap<HTMLElement, string>();
let sequence = 0;

export class ChatGPTAdapter {
  private contentCache = new WeakMap<HTMLElement, {
    text: string;
    targets: SectionTarget[];
    sections?: AnswerSection[];
  }>();
  private elements: HTMLElement[] | undefined;
  targets: Target[] = [];

  candidates(): HTMLElement[] {
    if (this.elements) return this.elements;
    const { root, scopedId } = activeRoot();
    const mounted = new Set(Array.from(root.querySelectorAll<HTMLElement>(CANDIDATE))
      .filter(el => belongsToConversation(el, scopedId) && layoutElement(el)));
    const hasMountedChild = (el: HTMLElement, selector: string) =>
      Array.from(el.querySelectorAll<HTMLElement>(selector)).some(child => mounted.has(child));

    this.elements = Array.from(mounted).filter(el => {
      if (el.parentElement?.closest(ROLE)) return false;
      if (el.matches(ROLE)) return true;
      if (el.matches(ASSISTANT_MESSAGE)) {
        return !el.parentElement?.closest(ASSISTANT_MESSAGE) && !hasMountedChild(el, ROLE);
      }
      if (el.matches(UNIT)) {
        return !el.parentElement?.closest(UNIT) && !hasMountedChild(el, IDENTIFIED);
      }
      if (el.matches(BODY)) {
        return !el.parentElement?.closest(UNIT + ', ' + ASSISTANT_MESSAGE);
      }
      return !el.parentElement?.closest(UNIT + ', ' + ASSISTANT_MESSAGE) &&
        !hasMountedChild(el, CANDIDATE);
    });
    return this.elements;
  }

  diagnostics(): Record<string, number> {
    const { root } = activeRoot();
    const selectors = {
      timeline: TIMELINE,
      thread: CONVERSATION_ROOT,
      turns: '[data-turn-key], [data-turn-id]',
      legacyRoles: ROLE,
      userUnits: USER_UNIT,
      assistantUnits: ASSISTANT_UNIT,
      userBubbles: USER_BUBBLE,
      responseBodies: ASSISTANT_BODY,
    };
    const counts = {
      ...Object.fromEntries(Object.entries(selectors).map(([name, selector]) =>
        [name, document.querySelectorAll(selector).length])),
      candidatesInRoot: root.querySelectorAll(CANDIDATE).length,
      visibleCandidates: this.candidates().length,
      candidateRoots: document.querySelectorAll(THREAD).length,
      frames: document.querySelectorAll('iframe').length,
    };
    // Attribute names reveal markup variants without copying any attribute values or text.
    const markers: Record<string, number> = {};
    const nodes = root.querySelectorAll('*');
    for (let index = 0; index < Math.min(nodes.length, 2500); index++) {
      for (const attribute of nodes[index]!.attributes) {
        if (!/^data-(?:chatgpt|content-search|conversation|message|thread|turn|response)-[a-z-]{1,50}$/.test(attribute.name)) continue;
        const key = 'attr:' + attribute.name;
        if (markers[key] || Object.keys(markers).length < 40) markers[key] = (markers[key] ?? 0) + 1;
      }
    }
    return { ...counts, ...markers };
  }

  stableId(element: HTMLElement): string | undefined {
    const direct = element.dataset.messageId?.trim() || element.dataset.chatgptSelectionMessageId?.trim();
    if (direct) return direct;
    if (!element.matches(UNIT + ', ' + BODY)) return;
    const searchIds = element.dataset.chatgptSearchMessageIds?.split(/\s+/);
    if (searchIds?.some(Boolean)) return singleId(searchIds);
    const bubble = element.querySelector<HTMLElement>(USER_BUBBLE);
    return bubble?.dataset.messageId?.trim() || singleId(bubble?.dataset.chatgptSearchMessageIds?.split(/\s+/) ?? []);
  }

  invalidate(record: MutationRecord): boolean {
    const element = record.target instanceof Element ? record.target : record.target.parentElement;
    let affected = false;
    for (let target = element?.closest<HTMLElement>(CANDIDATE); target; target = target.parentElement?.closest<HTMLElement>(CANDIDATE)) {
      this.contentCache.delete(target);
      affected = true;
    }
    if (element?.closest('title')) return true;
    const structure = CANDIDATE + ', ' + THREAD;
    const changed = record.type === 'attributes'
      ? !!element && (element.matches(structure) || !!element.querySelector(structure) || this.elements?.includes(element as HTMLElement))
      : record.type === 'childList' && [...record.addedNodes, ...record.removedNodes].some(node =>
        node instanceof Element && (node.matches(structure) || node.querySelector(structure)));
    if (changed) this.elements = undefined;
    return affected || !!changed;
  }

  reset() {
    this.rescan();
    this.contentCache = new WeakMap();
  }

  rescan() { this.elements = undefined; }

  scrollContainer(): Element | undefined {
    let element = this.targets[0]?.box.parentElement;
    while (element) {
      if (element.clientHeight > 0 &&
        (element.matches(TIMELINE) || (element.scrollHeight > element.clientHeight + 1 &&
          /auto|scroll|overlay/.test(getComputedStyle(element).overflowY)))) return element;
      element = element.parentElement;
    }
    return document.scrollingElement ?? undefined;
  }

  shouldIndexHistory(): boolean {
    const first = this.targets[0]?.box;
    const last = this.targets.at(-1)?.box;
    const scroll = this.scrollContainer();
    if (!first || !last || !scroll?.clientHeight || scroll.scrollHeight <= scroll.clientHeight + 80) return false;
    if (scroll.matches(TIMELINE) && scroll.querySelector('[data-measured-turn], [data-content-search-turn-key]')) return true;
    const turn = (box: HTMLElement) => box.closest('[data-turn-key], [data-turn-id], article') ?? box;
    const origin = scroll === document.scrollingElement ? 0 : scroll.getBoundingClientRect().top;
    const above = scroll.scrollTop + turn(first).getBoundingClientRect().top - origin;
    const below = scroll.scrollHeight - (scroll.scrollTop + turn(last).getBoundingClientRect().bottom - origin);
    return Math.max(above, below) > scroll.clientHeight;
  }

  read(elements = this.candidates()): Capture {
    const seen = new Set<string>();
    this.targets = [];
    for (const element of elements) {
      const role = messageRole(element);
      const box = layoutElement(element);
      if (!role || !box) continue;
      const stableId = this.stableId(element);
      const id = stableId || temporary.get(element) || 'temporary:' + ++sequence;
      if (seen.has(id)) continue;
      seen.add(id);
      if (!stableId) temporary.set(element, id);
      let content = this.contentCache.get(element);
      if (!content) {
        const targets = role === 'assistant' ? sectionTargets(element) : [];
        content = { text: serialize(element).trim(), targets, sections: targets.length ? targets.map(({ section }) => section) : undefined };
        this.contentCache.set(element, content);
      }
      const message: Message = { id, stable: !!stableId, role, text: content.text, order: this.targets.length };
      if (content.sections) message.sections = content.sections;
      this.targets.push({ message, element, box });
    }
    const notes = ['Loaded messages only. Earlier messages or gaps may be missing.'];
    if (this.targets[0]?.message.role === 'assistant') notes.push('The first loaded reply has no captured prompt.');
    if (this.targets.some(({ message }) => !message.text)) notes.push('Some loaded messages have no readable text.');
    return {
      conversationId: conversationId(location.href),
      title: document.title.trim() || 'ChatGPT conversation',
      source: 'live',
      coverage: notes.join(' '),
      messages: this.targets.map(target => target.message),
    };
  }

  current(): string | null {
    if (!this.targets.length) return null;
    let container = this.targets[0]!.box.parentElement;
    while (container && !/auto|scroll|overlay/.test(getComputedStyle(container).overflowY)) {
      container = container.parentElement;
    }
    const bounds = container?.getBoundingClientRect();
    const top = Math.max(0, bounds?.top ?? 0);
    const bottom = Math.min(window.innerHeight, bounds?.bottom ?? window.innerHeight);
    const line = top + (bottom - top) * 0.25;
    let low = 0;
    let high = this.targets.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (this.targets[mid]!.box.getBoundingClientRect().top <= line) low = mid + 1;
      else high = mid;
    }
    return this.targets[Math.max(0, low - 1)]!.message.id;
  }

  jumpTarget(id: string, section?: string): HTMLElement | undefined {
    const target = this.targets.find(target => target.message.id === id);
    if (!target?.element.isConnected || (target.message.stable && this.stableId(target.element) !== id)) return;
    const element = section === undefined ? target.element
      : (this.contentCache.get(target.element)?.targets ?? sectionTargets(target.element))
        .find(item => item.section.key === section)?.element;
    if (element?.isConnected) return layoutElement(element);
  }

  jump(id: string): boolean {
    const box = this.jumpTarget(id);
    if (!box) return false;
    box.scrollIntoView({ block: 'start', behavior: 'instant' });
    return true;
  }
}
