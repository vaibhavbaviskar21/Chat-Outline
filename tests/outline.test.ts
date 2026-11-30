// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatGPTAdapter } from '../src/outline/chatgpt';
import { exportCapture } from '../src/outline/download';
import { captureBranch, parseExport } from '../src/outline/export';
import { chunkRequest, chunkTranscript, mergeRequest, summaryRequest, transcript } from '../src/outline/handoff';
import { HistoryIndex } from '../src/outline/history';
import { conversationId, pairTurns, type Capture, type Message } from '../src/outline/model';
import { bookmarkKey, Bookmarks, matchingTarget } from '../src/outline/navigation';
import { excerptAt, matchesSection } from '../src/outline/search';

function message(id: string, role: Message['role'], text: string, order: number, stable = true): Message {
  return { id, role, text, order, stable };
}

function capture(messages: Message[], overrides: Partial<Capture> = {}): Capture {
  return { conversationId: 'first', source: 'live', title: 'Machine learning', coverage: 'Loaded messages only.', messages, ...overrides };
}

it('matches question aliases and retains the original case of text in an answer excerpt', () => {
  expect(matchesSection('Question 12: Indexing', 'Q12')).toBe(true);
  expect(matchesSection('12. Indexing', 'question 12')).toBe(true);
  expect(matchesSection('Question 120: Indexing', 'Q12')).toBe(false);
  expect(excerptAt('What is a B-tree index?', 'b-tree')).toEqual({ before: 'What is a ', match: 'B-tree', after: ' index?' });
});

it('round-trips section targets in JSON and escapes potentially active text in printable HTML', () => {
  const prompt = message('u1', 'user', '<script>example()</script>', 0);
  const answer = { ...message('a1', 'assistant', 'Question 12: Indexing', 1),
    sections: [{ key: 'Question 12: Indexing:1', title: 'Question 12: Indexing' }] };
  const original = capture([prompt, answer], { title: '<Private & local>' });
  const entry = parseExport(exportCapture(original, 'json'))[0]!;
  expect(captureBranch(entry, entry.active!).messages).toEqual(original.messages);
  const html = exportCapture(original, 'html');
  expect(html).toContain('&lt;Private &amp; local&gt;');
  expect(html).toContain('&lt;script&gt;example()&lt;/script&gt;');
  expect(html).not.toContain('<script>');
});

it('joins overlapping history windows, updates offsets, and rejects an unexpected branch', () => {
  const index = new HistoryIndex();
  const entry = (id: string, offset = 0) => ({ message: message(id, 'user', id, 0), offset });
  expect(index.add([entry('one'), entry('two')], 'walk')).toBe(true);
  expect(index.add([entry('two', 100), entry('three')], 'walk')).toBe(true);
  const snapshot = index.messages();
  expect(snapshot.map(message => [message.id, message.order])).toEqual([['one', 0], ['two', 1], ['three', 2]]);
  expect(index.add([entry('two', 140)])).toBe(true);
  expect(index.find('two')?.offset).toBe(140);
  expect(index.messages()).toBe(snapshot);
  expect(index.add([entry('one'), entry('new branch'), entry('three')])).toBe(false);
  expect(index.add([entry('unknown')])).toBe(false);
  expect(index.add([entry('unknown')], 'walk')).toBe(true);
  expect(index.gaps).toBe(true);
});

it('keeps the indexed tail when the previous reply is unmounted and a streamed reply gets its final ID', () => {
  const index = new HistoryIndex();
  const entry = (id: string, role: Message['role'], offset: number, stable = true) => ({ message: message(id, role, id, 0, stable), offset });
  const first = entry('first', 'user', 200);
  const reply = entry('first-reply', 'assistant', 300);
  const next = entry('next', 'user', 500);
  const streaming = entry('streaming', 'assistant', 600, false);
  const finished = entry('final', 'assistant', 600);
  index.add([first, reply]);
  expect(index.add([entry('unrelated window', 'user', 0)], 'live')).toBe(true);
  expect(index.messages().map(message => message.id)).toEqual(['first', 'first-reply']);
  expect(index.add([first, next, streaming], 'live')).toBe(true);
  expect(index.messages().map(message => message.id)).toEqual(['first', 'first-reply', 'next', 'streaming']);
  expect(index.add([next, finished], 'live')).toBe(true);
  expect(index.messages().map(message => message.id)).toEqual(['first', 'first-reply', 'next', 'final']);
  expect(index.find('streaming')).toBeUndefined();
  expect(index.add([first, entry('different branch', 'user', 230), next], 'live')).toBe(false);
});

describe('ChatGPT DOM adapter', () => {
  beforeEach(() => {
    const fixture = readFileSync('tests/chatgpt-fixture.html', 'utf8');
    document.body.innerHTML = new DOMParser().parseFromString(fixture, 'text/html').body.innerHTML;
    window.history.replaceState({}, '', '/g/g-study/c/first');
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([new DOMRect()] as unknown as DOMRectList);
  });

  afterEach(() => vi.restoreAllMocks());

  it('finds headings and numbered exam questions and keeps duplicate titles distinct', () => {
    const answer = document.querySelector('[data-message-id="a1"]')!;
    answer.innerHTML = `
      <h3 id="one">Question 1: Explain joins</h3>
      <p><strong>Q2. Define normalization</strong></p>
      <p hidden>Q3. Hidden material</p>
      <ol start="4"><li><p>Compare index types.</p><p>Answer body</p></li><li>Ordinary list item</li></ol>
      <h3 id="duplicate">Question 1: Explain joins</h3>
      <pre><code>Q99. Code example</code></pre>`;
    const adapter = new ChatGPTAdapter();
    const capture = adapter.read();
    const sections = capture.messages.find(message => message.id === 'a1')!.sections!;
    expect(sections.map(section => section.title)).toEqual([
      'Question 1: Explain joins', 'Q2. Define normalization', '4. Compare index types.', 'Question 1: Explain joins',
    ]);
    expect(adapter.jumpTarget('a1', sections[0]!.key)?.id).toBe('one');
    expect(adapter.jumpTarget('a1', sections.at(-1)!.key)?.id).toBe('duplicate');
    expect(adapter.jumpTarget('a1', 'missing')).toBeUndefined();
  });

  it('pairs multiple answers and uses exact jump IDs after filtering', () => {
    const adapter = new ChatGPTAdapter();
    const result = adapter.read();
    expect(result.conversationId).toBe('first');
    expect(result.messages.map(item => item.id)).toEqual(['u1', 'a1', 'a2', 'u2', 'a3']);
    expect(pairTurns(result.messages).map(turn => turn.answers.map(answer => answer.id))).toEqual([['a1', 'a2'], ['a3']]);
    const filtered = pairTurns(result.messages).filter(turn => turn.prompt.text.includes('K-means'));
    const el = document.querySelector<HTMLElement>('[data-message-id="u2"]')!;
    el.scrollIntoView = vi.fn();
    expect(adapter.jump(filtered[0]!.prompt.id)).toBe(true);
    expect(el.scrollIntoView).toHaveBeenCalledOnce();
    el.dataset.messageId = 'replacement';
    expect(adapter.jump('u2')).toBe(false);
  });

  it('captures the newer Project thread DOM, including an attachment-only prompt and separate answers', () => {
    const fixture = readFileSync('tests/chatgpt-project-fixture.html', 'utf8');
    document.body.innerHTML = new DOMParser().parseFromString(fixture, 'text/html').body.innerHTML;
    const adapter = new ChatGPTAdapter();
    const result = adapter.read();
    expect(result.conversationId).toBe('first');
    expect(result.messages.map(item => item.role)).toEqual(['user', 'assistant', 'assistant', 'user', 'assistant']);
    expect(result.messages.filter(item => item.stable).map(item => item.id))
      .toEqual(['project-u1', 'project-a1', 'project-a2', 'project-u2']);
    expect(result.messages[0]?.text).toBe('[Attachment contents unavailable]');
    expect(result.messages[2]?.text).toBe('What should I review first?');
    expect(result.messages[3]?.text).toBe('List the repeated questions.');
    expect(result.messages[4]?.text).toBe('Start with clustering.');
    expect(result.messages.map(item => item.text).join('\n')).not.toMatch(/Inactive branch|Other conversation preview/);
    const reply = document.querySelector<HTMLElement>('[data-chatgpt-selection-message-id="project-a2"]')!;
    reply.scrollIntoView = vi.fn();
    expect(adapter.jump(pairTurns(result.messages)[0]!.answers[1]!.id)).toBe(true);
    expect(reply.scrollIntoView).toHaveBeenCalledOnce();
    reply.dataset.chatgptSelectionMessageId = 'changed';
    expect(adapter.jump('project-a2')).toBe(false);
  });

  it('chooses the current conversation root over another mounted thread', () => {
    document.body.innerHTML = `
      <div data-app-action-timeline-scroll role="region">
        <div data-chatgpt-conversation-selection-target="previous"><div data-user-message-bubble>Previous thread</div></div>
        <div data-chatgpt-conversation-selection-target="first"><div data-user-message-bubble>Current thread</div></div>
      </div>`;
    const adapter = new ChatGPTAdapter();
    expect(adapter.read().messages.map(item => item.text)).toEqual(['Current thread']);
    expect(adapter.diagnostics()).toMatchObject({ timeline: 1, userBubbles: 2, visibleCandidates: 1 });
  });

  it('finds a populated timeline when the root named for the current chat is an empty shell', () => {
    document.body.innerHTML = '<div data-chatgpt-conversation-selection-target="first" style="height: 1px"></div>' +
      '<div data-app-action-timeline-scroll role="region">' +
      '<div data-chatgpt-conversation-selection-target="previous"><div data-user-message-bubble>Previous thread</div></div>' +
      '<div data-thread-find-target="conversation"><div data-user-message-bubble>Visible prompt</div>' +
      '<div data-response-body>Visible answer</div></div></div>';
    expect(new ChatGPTAdapter().read().messages.map(message => message.text)).toEqual(['Visible prompt', 'Visible answer']);
  });

  it('waits when an empty current root and a previous thread are the only mounted conversations', () => {
    document.body.innerHTML = '<div data-chatgpt-conversation-selection-target="first" style="height: 1px"></div>' +
      '<div data-app-action-timeline-scroll role="region">' +
      '<div data-chatgpt-conversation-selection-target="previous"><div data-user-message-bubble>Previous thread</div></div></div>';
    expect(new ChatGPTAdapter().read().messages).toEqual([]);
  });

  it('preserves formatting, deduplicates stable IDs and isolates fallback and hidden branches', () => {
    const main = document.querySelector('main')!;
    main.insertAdjacentHTML('beforeend', `
      <div hidden data-message-author-role="assistant" data-message-id="old-branch">Hidden answer</div>
      <article data-testid="conversation-turn-9" data-turn="user"><div class="user-turn">Fallback prompt</div></article>
      <article class="agent-turn"><p>A formula <span class="katex"><annotation encoding="application/x-tex">x^2</annotation></span></p>
      <div data-testid="attachment-file">notes.pdf</div></article>
      <article><div data-message-author-role="assistant" data-message-id="a1">Duplicate</div></article>`);
    const result = new ChatGPTAdapter().read();
    expect(result.messages).toHaveLength(7);
    expect(result.messages[1]?.text).toContain('1. Find core points');
    expect(result.messages[1]?.text).toContain('```python');
    expect(result.messages[5]).toMatchObject({ text: 'Fallback prompt', stable: false, role: 'user' });
    expect(result.messages[6]?.text).toContain('$x^2$');
    expect(result.messages[6]?.text).toContain('[Attachment contents unavailable]');
    expect(result.messages.map(item => item.text).join('\n')).not.toMatch(/Hidden answer|Duplicate/);
  });

  it('tracks the same turn deep in a long answer and then moves to the next prompt', () => {
    const adapter = new ChatGPTAdapter();
    const result = adapter.read();
    let scroll = 0;
    const start = [50, 180, 2050, 2200, 2360];
    adapter.targets.forEach(({ element }, index) => {
      element.getBoundingClientRect = () => new DOMRect(0, start[index]! - scroll, 500, index === 1 ? 1870 : 130);
    });
    scroll = 700;
    expect(adapter.current()).toBe('a1');
    scroll = 1730;
    expect(adapter.current()).toBe('a1');
    scroll = 2080;
    expect(adapter.current()).toBe('u2');
    expect(result.coverage).toMatch(/gaps may be missing/);
  });

  it('marks unloaded or unreadable page sections and handles empty captures', () => {
    document.body.innerHTML = '<main><div data-message-author-role="assistant" data-message-id="answer"></div></main>';
    const result = new ChatGPTAdapter().read();
    expect(result.coverage).toMatch(/no captured prompt.*no readable text/);
    expect(pairTurns(result.messages)).toEqual([]);
    document.body.replaceChildren();
    expect(new ChatGPTAdapter().read().messages).toEqual([]);
  });
});

describe('local export capture', () => {
  const node = (parent: string | null, role: string, id: string | undefined, parts: unknown[]) => ({
    parent, message: { id, author: { role }, content: { parts } },
  });
  const mapping = {
    root: { parent: null, message: null },
    u: node('root', 'user', 'u', ['K-means question']),
    first: node('u', 'assistant', 'a', ['Original answer']),
    second: node('u', 'assistant', 'b', ['Revised answer', { asset_pointer: 'file' }]),
    duplicate: node('second', 'assistant', 'b', ['Duplicate']),
    next: node('duplicate', 'user', undefined, ['Follow up']),
  };

  it('defaults to an active branch, keeps order, and marks unavailable parts', () => {
    const [entry] = parseExport(JSON.stringify([{ title: 'Exported study notes', id: 'first', mapping, current_node: 'next' }]));
    expect(entry?.branches).toEqual(['first', 'next']);
    const result = captureBranch(entry!, entry!.active!);
    expect(result.messages.map(item => item.id)).toEqual(['u', 'b', 'temporary:export:next']);
    expect(result.messages[1]?.text).toContain('[Attachment or unsupported message part unavailable]');
    expect(result.coverage).toContain('missing or unsupported content');
    expect(captureBranch(entry!, 'first').messages.map(item => item.text)).toEqual(['K-means question', 'Original answer']);
  });

  it('surfaces ambiguous, partial, malformed and unsupported data', () => {
    const [entry] = parseExport(JSON.stringify({ mapping, current_node: 'missing' }));
    expect(entry?.active).toBeUndefined();
    expect(entry?.branches).toHaveLength(2);
    const [partial] = parseExport(JSON.stringify({ mapping: { u: node('missing', 'user', 'u', []) } }));
    expect(captureBranch(partial!, 'u').coverage).toContain('earlier branch node is missing');
    expect(captureBranch(partial!, 'u').messages[0]?.text).toBe('[Message text unavailable]');
    const [cyclic] = parseExport(JSON.stringify({ current_node: 'a', mapping: { a: node('a', 'assistant', 'a', []) } }));
    expect(() => captureBranch(cyclic!, 'a')).toThrow(/cycle/);
    expect(() => parseExport('')).toThrow(/Invalid JSON/);
    expect(() => parseExport('[]')).toThrow(/no conversations/);
    expect(() => parseExport('{"conversation":"wrong"}')).toThrow(/Unsupported/);
  });
});

it('only matches imported targets with a stable message ID and conversation ID', () => {
  const prompt = message('u', 'user', 'Prompt', 0);
  const live = capture([prompt]);
  const imported = capture([prompt], { source: 'export' });
  expect(matchingTarget(imported, prompt, live)).toBe('u');
  expect(matchingTarget(imported, prompt, capture([prompt], { conversationId: 'second' }))).toBeUndefined();
  expect(matchingTarget(imported, { ...prompt, stable: false }, live)).toBeUndefined();
  expect(conversationId('https://chatgpt.com/g/g-study/c/first')).toBe('first');
  expect(conversationId('https://chatgpt.com/g/g-study')).toBeNull();
});

it('stores only reliable bookmarks and persists them within the matching conversation', async () => {
  const values: Record<string, boolean> = {};
  const storage = {
    get: async () => ({ ...values }),
    set: async (items: Record<string, boolean>) => { Object.assign(values, items); },
    remove: async (key: string) => { delete values[key]; },
  } as Pick<chrome.storage.StorageArea, 'get' | 'set' | 'remove'>;
  const prompt = message('u', 'user', 'Prompt', 0);
  const first = bookmarkKey(capture([prompt]), prompt)!;
  const second = bookmarkKey(capture([prompt], { conversationId: 'second' }), prompt)!;
  await new Bookmarks(storage).set(first, true);
  await new Bookmarks(storage).set(second, true);
  await new Bookmarks(storage).set(first, false);
  expect(await new Bookmarks(storage).read()).toEqual(new Set([second]));
  expect(bookmarkKey(capture([prompt], { conversationId: null }), prompt)).toBeUndefined();
  expect(bookmarkKey(capture([prompt]), { ...prompt, stable: false })).toBeUndefined();
});

it('builds complete summary and merge requests and splits without losing any data', () => {
  const messages = [message('u1', 'user', 'Use SPPU exam style.', 0),
    message('a1', 'assistant', 'x'.repeat(33) + '🎯\n' + 'z'.repeat(150), 1),
    message('u2', 'user', 'Correction: eps = 0.4', 2)];
  const input = capture(messages);
  const formatted = transcript(input);
  const chunks = chunkTranscript(messages, 48);
  expect(chunks.map(chunk => chunk.text).join('')).toBe(formatted.slice(formatted.indexOf('[M1]')));
  expect(chunks.every(chunk => chunk.text.length <= 48 && !/[\uD800-\uDBFF]$/.test(chunk.text))).toBe(true);
  const full = summaryRequest(input);
  expect(full).toContain(formatted);
  expect(full).toMatch(/later explicit corrections/);
  expect(full).toMatch(/Unfinished work and the next task/);
  const continuation = chunks.findIndex(chunk => chunk.continuesMessage === 2);
  expect(chunkRequest(input, chunks, continuation)).toContain('continuation of [M2]');
  expect(mergeRequest(input, chunks.length)).toContain(chunks.length + ' ordered chunk summaries');
  expect(chunkTranscript([])).toEqual([]);
});
