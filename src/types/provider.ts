// ============================================================
// AI Context Bridge — Provider Adapter Types
// Abstraction layer for AI chat platform interaction
// ============================================================

import type {
  ConversationDetection,
  RawConversation,
  ConversationChange,
  ProviderId,
} from './conversation';

// ────────────────────────────────────────────────────────────
// Composer Handle
// ────────────────────────────────────────────────────────────

export interface ComposerHandle {
  element: HTMLElement;
  setText(text: string): void;
  getText(): string;
  focus(): void;
  clear(): void;
}

// ────────────────────────────────────────────────────────────
// Injection Options
// ────────────────────────────────────────────────────────────

export interface InjectionOptions {
  /** Whether to clear existing content before injecting */
  clearFirst?: boolean;
  /** Whether to auto-send (default: false, safety measure) */
  autoSend?: boolean;
  /** Whether to focus the composer after injection */
  focusAfter?: boolean;
}

// ────────────────────────────────────────────────────────────
// Extraction Options
// ────────────────────────────────────────────────────────────

export interface ExtractionOptions {
  /** Attempt to scroll up and load older messages */
  scrollAssisted?: boolean;
  /** Max scroll attempts for scroll-assisted capture */
  maxScrollAttempts?: number;
  /** Throttle delay between scroll attempts (ms) */
  scrollThrottleMs?: number;
  /** Include metadata-only messages that couldn't be fully captured */
  includePartial?: boolean;
}

// ────────────────────────────────────────────────────────────
// Selector Strategy
// ────────────────────────────────────────────────────────────

export interface SelectorStrategy {
  /** Human label for debugging */
  name: string;
  /** Priority (lower = try first) */
  priority: number;
  /** CSS selector or function */
  selector: string;
  /** Strategy type */
  type: 'semantic' | 'structural' | 'heuristic';
  /** Verify found element is valid */
  validate?: (element: Element) => boolean;
}

export interface SelectorRegistry {
  conversationContainer: SelectorStrategy[];
  messageGroup: SelectorStrategy[];
  userMessage: SelectorStrategy[];
  assistantMessage: SelectorStrategy[];
  messageContent: SelectorStrategy[];
  codeBlock: SelectorStrategy[];
  composer: SelectorStrategy[];
  sendButton: SelectorStrategy[];
  conversationTitle: SelectorStrategy[];
  modelIndicator: SelectorStrategy[];
}

// ────────────────────────────────────────────────────────────
// Provider Adapter Interface
// ────────────────────────────────────────────────────────────

export interface AIProviderAdapter {
  /** Unique provider identifier */
  readonly id: ProviderId;

  /** Human-readable provider name */
  readonly name: string;

  /** Adapter version for tracking DOM strategy changes */
  readonly version: string;

  /** Check if this adapter handles the given URL */
  matches(url: string): boolean;

  /** Detect whether a conversation is currently visible */
  detectConversation(): Promise<ConversationDetection>;

  /** Extract the full visible conversation */
  extractConversation(options?: ExtractionOptions): Promise<RawConversation>;

  /** Observe the conversation for changes (returns unsubscribe function) */
  observeConversation(
    callback: (event: ConversationChange) => void
  ): () => void;

  /** Get a handle to the composer/input area */
  getComposer(): Promise<ComposerHandle | null>;

  /** Inject a prompt into the composer */
  injectPrompt(prompt: string, options?: InjectionOptions): Promise<void>;

  /** Get selector registry for this provider */
  getSelectors(): SelectorRegistry;
}

// ────────────────────────────────────────────────────────────
// Provider Registration
// ────────────────────────────────────────────────────────────

export interface ProviderRegistryInterface {
  register(adapter: AIProviderAdapter): void;
  unregister(id: ProviderId): void;
  getAdapter(url: string): AIProviderAdapter | null;
  getAdapterById(id: ProviderId): AIProviderAdapter | null;
  getAllAdapters(): AIProviderAdapter[];
  getRegisteredIds(): ProviderId[];
}
