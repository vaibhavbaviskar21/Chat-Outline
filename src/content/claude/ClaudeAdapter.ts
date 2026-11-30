// ============================================================
// AI Context Bridge — Claude Adapter
// AIProviderAdapter implementation for claude.ai
// ============================================================

import type {
  AIProviderAdapter,
  ComposerHandle,
  ExtractionOptions,
  InjectionOptions,
  SelectorRegistry,
} from '@/types/provider';
import type {
  ConversationChange,
  ConversationDetection,
  RawConversation,
  RawMessage,
  ExtractionWarning,
} from '@/types/conversation';
import { CLAUDE_SELECTORS } from './claude-selectors';
import { findElements, findFirstElement } from '../extraction/ExtractionEngine';
import { detectRole, inferRolesFromPattern } from '../extraction/RoleDetector';
import { Logger } from '@/core/logging/Logger';

const log = new Logger('ClaudeAdapter');

export class ClaudeAdapter implements AIProviderAdapter {
  readonly id = 'claude' as const;
  readonly name = 'Claude';
  readonly version = '1.0.0';

  private observer: MutationObserver | null = null;

  matches(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.hostname === 'claude.ai' || parsed.hostname === 'www.claude.ai';
    } catch {
      return false;
    }
  }

  async detectConversation(): Promise<ConversationDetection> {
    const url = window.location.href;

    if (!this.matches(url)) {
      return { detected: false, provider: this.id, url };
    }

    // Check if we're on a conversation page (URL contains /chat/)
    const isConversationPage = /\/chat\/[a-f0-9-]+/i.test(url);

    const messages = findElements(document, CLAUDE_SELECTORS.messageGroup);
    const title = this.getTitle();

    return {
      detected: isConversationPage || messages.length > 0,
      provider: this.id,
      conversationId: this.extractConversationIdFromUrl(url),
      title,
      messageCount: messages.length,
      url,
    };
  }

  async extractConversation(options?: ExtractionOptions): Promise<RawConversation> {
    const warnings: ExtractionWarning[] = [];
    const messages: RawMessage[] = [];

    // Find all message groups
    const messageElements = findElements(document, CLAUDE_SELECTORS.messageGroup);

    if (messageElements.length === 0) {
      // Try alternate approach: look for any prose/markdown containers
      const altElements = document.querySelectorAll('.prose, [class*="prose"]');
      if (altElements.length === 0) {
        warnings.push({
          code: 'NO_MESSAGES',
          message: 'No message elements found. The conversation may not be fully loaded.',
        });
      }
    }

    messageElements.forEach((el, index) => {
      const role = detectRole(el, CLAUDE_SELECTORS.userMessage, CLAUDE_SELECTORS.assistantMessage);

      // Find content within message
      const contentEl = findFirstElement(el, CLAUDE_SELECTORS.messageContent) ?? el;

      const codeBlocks: Array<{ language?: string; content: string }> = [];
      const codeElements = findElements(contentEl, CLAUDE_SELECTORS.codeBlock);
      for (const codeEl of codeElements) {
        const code = codeEl.querySelector('code') ?? codeEl;
        const content = code.textContent?.trim() ?? '';
        if (!content) continue;

        let language: string | undefined;
        const cls = code.className ?? '';
        if (typeof cls === 'string') {
          const match = cls.match(/(?:language|lang)-(\w+)/i);
          if (match?.[1]) language = match[1];
        }
        // Check for language label in code block header
        const container = codeEl.closest('[class*="code"]');
        if (!language && container) {
          const label = container.querySelector('span, button span');
          if (label?.textContent?.trim()) {
            language = label.textContent.trim().toLowerCase();
          }
        }

        codeBlocks.push({ language, content });
      }

      messages.push({
        role,
        htmlContent: contentEl.innerHTML,
        textContent: contentEl.textContent?.trim() ?? '',
        codeBlocks,
        sequence: index,
      });
    });

    // Fix unknown roles
    const roles = messages.map((m) => m.role);
    const inferred = inferRolesFromPattern(roles);
    messages.forEach((m, i) => {
      m.role = inferred[i]!;
    });

    return {
      provider: this.id,
      title: this.getTitle(),
      sourceUrl: window.location.href,
      messages,
      model: this.getModel(),
      extractedAt: new Date().toISOString(),
      warnings,
      scrollAssisted: options?.scrollAssisted ?? false,
    };
  }

  observeConversation(callback: (event: ConversationChange) => void): () => void {
    if (this.observer) {
      this.observer.disconnect();
    }

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let lastMessageCount = findElements(document, CLAUDE_SELECTORS.messageGroup).length;

    const container = findFirstElement(document, CLAUDE_SELECTORS.conversationContainer)
      ?? document.querySelector('main')
      ?? document.body;

    this.observer = new MutationObserver(() => {
      if (debounceTimer) clearTimeout(debounceTimer);

      debounceTimer = setTimeout(() => {
        const currentCount = findElements(document, CLAUDE_SELECTORS.messageGroup).length;

        if (currentCount > lastMessageCount) {
          callback({
            type: 'new_message',
            timestamp: new Date().toISOString(),
            messageSequence: currentCount - 1,
          });
        } else if (currentCount < lastMessageCount) {
          callback({
            type: 'message_deleted',
            timestamp: new Date().toISOString(),
          });
        }

        lastMessageCount = currentCount;
      }, 500); // 500ms debounce
    });

    this.observer.observe(container, {
      childList: true,
      subtree: true,
      characterData: false,
    });

    log.info('Started observing Claude conversation');

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      this.observer?.disconnect();
      this.observer = null;
      log.info('Stopped observing Claude conversation');
    };
  }

  async getComposer(): Promise<ComposerHandle | null> {
    const el = findFirstElement(document, CLAUDE_SELECTORS.composer);
    if (!el || !(el instanceof HTMLElement)) return null;

    const isContentEditable = el.getAttribute('contenteditable') === 'true';

    return {
      element: el,
      setText(text: string) {
        if (isContentEditable) {
          // For contenteditable (ProseMirror), we need to set innerHTML
          // and dispatch an input event for React to pick it up
          el.focus();
          el.innerHTML = '';
          // Use insertText for better compatibility with ProseMirror
          document.execCommand('selectAll', false);
          document.execCommand('insertText', false, text);
        } else if (el instanceof HTMLTextAreaElement) {
          const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype, 'value'
          )?.set;
          nativeInputValueSetter?.call(el, text);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      },
      getText() {
        if (isContentEditable) {
          return el.textContent ?? '';
        }
        return (el as HTMLTextAreaElement).value ?? '';
      },
      focus() {
        el.focus();
      },
      clear() {
        if (isContentEditable) {
          el.innerHTML = '<p><br></p>';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        } else if (el instanceof HTMLTextAreaElement) {
          const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype, 'value'
          )?.set;
          nativeInputValueSetter?.call(el, '');
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
      },
    };
  }

  async injectPrompt(prompt: string, options?: InjectionOptions): Promise<void> {
    const composer = await this.getComposer();
    if (!composer) {
      throw new Error('Claude composer not found. Is a conversation open?');
    }

    if (options?.clearFirst) {
      composer.clear();
      await sleep(100);
    }

    composer.focus();
    await sleep(50);
    composer.setText(prompt);

    if (options?.focusAfter !== false) {
      composer.focus();
    }

    // NOTE: autoSend is intentionally NOT the default.
    // The user must explicitly review and press Send.
    if (options?.autoSend) {
      await sleep(200);
      const sendBtn = findFirstElement(document, CLAUDE_SELECTORS.sendButton);
      if (sendBtn instanceof HTMLElement) {
        sendBtn.click();
      }
    }

    log.info('Prompt injected into Claude composer');
  }

  getSelectors(): SelectorRegistry {
    return CLAUDE_SELECTORS;
  }

  // ── Private Helpers ──

  private getTitle(): string | undefined {
    const el = findFirstElement(document, CLAUDE_SELECTORS.conversationTitle);
    const text = el?.textContent?.trim();
    if (text && text.length > 0) return text;

    // Fallback: document title
    const docTitle = document.title;
    if (docTitle && !docTitle.includes('Claude') && docTitle.length > 0) {
      return docTitle;
    }
    return undefined;
  }

  private getModel(): string | undefined {
    const el = findFirstElement(document, CLAUDE_SELECTORS.modelIndicator);
    return el?.textContent?.trim() || undefined;
  }

  private extractConversationIdFromUrl(url: string): string | undefined {
    const match = url.match(/\/chat\/([a-f0-9-]+)/i);
    return match?.[1];
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
