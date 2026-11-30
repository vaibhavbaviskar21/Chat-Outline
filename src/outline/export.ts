import type { Capture, Message, Role } from './model';

type RecordValue = Record<string, unknown>;
const object = (value: unknown): RecordValue | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : undefined;
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value : undefined;

function readSections(value: unknown): Message['sections'] {
  if (!Array.isArray(value)) return;
  const sections = new Map<string, { key: string; title: string }>();
  for (const entry of value) {
    const data = object(entry);
    const key = text(data?.key);
    const title = text(data?.title);
    if (key && title && !sections.has(key)) sections.set(key, { key, title });
  }
  return sections.size ? [...sections.values()] : undefined;
}

export interface ExportConversation {
  title: string;
  id: string | null;
  mapping: RecordValue;
  active: string | undefined;
  branches: string[];
}

export function parseExport(input: string): ExportConversation[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Invalid JSON. Extract the ChatGPT export ZIP and select a conversations JSON file.');
  }
  const entries = Array.isArray(parsed) ? parsed : [parsed];
  if (!entries.length) throw new Error('This export contains no conversations.');
  return entries.map((entry, index) => {
    const record = object(entry);
    const mapping = object(record?.mapping);
    if (!record || !mapping || !Object.keys(mapping).length) {
      throw new Error('Unsupported export format. Select a conversations JSON file with a message mapping.');
    }
    const nodes = Object.keys(mapping);
    const parents = new Set(nodes.map(key => text(object(mapping[key])?.parent)));
    const branches = nodes.filter(key => !parents.has(key) && object(mapping[key]));
    const preferred = text(record.current_node);
    const active = preferred && Object.hasOwn(mapping, preferred) && object(mapping[preferred])
      ? preferred : undefined;
    if (!active && !branches.length) throw new Error('This export has no readable conversation branch.');
    if (active && !branches.includes(active)) branches.unshift(active);
    return {
      title: text(record.title) ?? 'Untitled conversation ' + (index + 1),
      id: text(record.conversation_id) ?? text(record.id) ?? null,
      mapping,
      active,
      branches,
    };
  });
}

export function branchLabel(conversation: ExportConversation, head: string): string {
  const message = object(object(conversation.mapping[head])?.message);
  const parts = object(message?.content)?.parts;
  const excerpt = Array.isArray(parts) ? parts.find(part => typeof part === 'string' && part.trim()) : '';
  return (head === conversation.active ? 'Active branch' : 'Branch') + ' · ' +
    (typeof excerpt === 'string' && excerpt ? excerpt.replace(/\s+/g, ' ').slice(0, 75) + ' · ' : '') + head;
}

export function captureBranch(conversation: ExportConversation, head: string): Capture {
  if (!conversation.branches.includes(head)) throw new Error('Select a conversation branch.');
  const path: Array<[string, RecordValue]> = [];
  const visited = new Set<string>();
  const notes: string[] = ['Selected branch from a local ChatGPT export. Attachments and unsupported content may be missing.'];
  let cursor: string | undefined = head;
  while (cursor) {
    if (visited.has(cursor)) throw new Error('This export branch contains a cycle.');
    const node: RecordValue | undefined = Object.hasOwn(conversation.mapping, cursor)
      ? object(conversation.mapping[cursor]) : undefined;
    if (!node) {
      notes.push('An earlier branch node is missing from the file.');
      break;
    }
    visited.add(cursor);
    path.push([cursor, node]);
    cursor = text(node.parent);
  }

  const seen = new Set<string>();
  let partial = false;
  const messages: Message[] = [];
  for (const [key, node] of path.reverse()) {
    const message = object(node.message);
    if (!message) {
      partial ||= node.message !== null && node.message !== undefined;
      continue;
    }
    const role = object(message.author)?.role;
    if (role !== 'user' && role !== 'assistant') {
      partial ||= typeof role !== 'string';
      continue;
    }
    if (object(message.metadata)?.is_visually_hidden_from_conversation === true) continue;
    const stableId = text(message.id);
    const id = stableId ?? 'temporary:export:' + key;
    if (seen.has(id)) continue;
    seen.add(id);
    const content = object(message.content);
    const metadata = object(message.metadata);
    const parts = Array.isArray(content?.parts) ? content.parts : [];
    const rendered = parts.map(part => {
      if (typeof part === 'string') return part;
      partial = true;
      return '[Attachment or unsupported message part unavailable]';
    });
    if (!parts.length && typeof content?.text === 'string') rendered.push(content.text);
    if (Array.isArray(metadata?.attachments) && metadata.attachments.length) {
      rendered.push('[Attachment contents unavailable]');
    }
    if (!rendered.some(part => part.trim())) {
      partial = true;
      rendered.push('[Message text unavailable]');
    }
    messages.push({ id, stable: !!stableId, role: role as Role, text: rendered.join('\n'), order: messages.length,
      sections: role === 'assistant' ? readSections(metadata?.chat_outline_sections) : undefined });
  }
  if (partial) notes.push('Some messages have missing or unsupported content.');
  return { conversationId: conversation.id, title: conversation.title, source: 'export', coverage: notes.join(' '), messages };
}
