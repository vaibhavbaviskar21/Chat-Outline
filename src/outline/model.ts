export type Role = 'user' | 'assistant';
export type ColorMode = 'light' | 'dark';

export interface AnswerSection {
  key: string;
  title: string;
}

export interface Message {
  id: string;
  stable: boolean;
  role: Role;
  text: string;
  order: number;
  sections?: AnswerSection[];
}

export interface Capture {
  conversationId: string | null;
  title: string;
  source: 'live' | 'export';
  coverage: string;
  messages: Message[];
}

export interface Turn {
  prompt: Message;
  answers: Message[];
  number: number;
}

export function pairTurns(messages: Message[]): Turn[] {
  const turns: Turn[] = [];
  for (const message of messages) {
    if (message.role === 'user') {
      turns.push({ prompt: message, answers: [], number: turns.length + 1 });
    } else {
      turns.at(-1)?.answers.push(message);
    }
  }
  return turns;
}

export function conversationId(url: string): string | null {
  return new URL(url).pathname.match(/(?:^|\/)c\/([\w-]+)(?:\/|$)/)?.[1] ?? null;
}

export function isChatGPT(url?: string): boolean {
  return !!url && new URL(url).origin === 'https://chatgpt.com';
}

export const PORT = 'chat-outline';
export const PORT_PROTOCOL = 7;
export interface Jump {
  route: string;
  revision: number;
  id: string;
  section?: string;
}
export type PageRequest = Jump | { refresh: true } | { type: 'loadHistory' | 'cancelHistory' };
export type PageEvent =
  | { type: 'hello'; protocol: number; pageKind: 'project' | 'conversation' | 'other' }
  | { type: 'appearance'; colorMode: ColorMode | null }
  | { type: 'snapshot'; route: string; revision: number; capture: Capture; current: string | null; candidates: number; waiting: boolean; titleRead: boolean; diagnostics?: Record<string, number> }
  | { type: 'scanFailed'; stage: 'locate' | 'extract' | 'publish' }
  | { type: 'history'; state: 'scanning' | 'finished' | 'partial' | 'cancelled' | 'paused' | 'unavailable'; count: number }
  | { type: 'position'; revision: number; current: string | null }
  | { type: 'jumpResult'; revision: number; outcome: 'stale route' | 'stale snapshot' | 'target unavailable' }
  | { type: 'jumpResult'; revision: number; outcome: 'scroll requested'; before: number; after: number };
