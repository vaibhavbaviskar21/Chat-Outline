// ============================================================
// AI Context Bridge — ChatGPT Adapter
// AIProviderAdapter implementation for chatgpt.com / chat.openai.com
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
import { CHATGPT_SELECTORS } from './chatgpt-selectors';
import { findElements, findFirstElement } from '../extraction/ExtractionEngine';
import { detectRole, inferRolesFromPattern } from '../extraction/RoleDetector';
import { Logger } from '@/core/logging/Logger';

const log = new Logger('ChatGPTAdapter');

export class ChatGPTAdapter implements AIProviderAdapter {
  readonly id = 'chatgpt' as const;
  readonly name = 'ChatGPT';
  readonly version = '1.0.0';

  private observer: MutationObserver | null = null;

  matches(url: string): boolean {
    try {
      const parsed = new URL(url);
      return (
        parsed.hostname === 'chatgpt.com' ||
        parsed.hostname === 'www.chatgpt.com' ||
        parsed.hostname === 'chat.openai.com'
      );
    } catch {
      return false;
    }
  }

  async detectConversation(): Promise<ConversationDetection> {
    const url = window.location.href;

    if (!this.matches(url)) {
      return { detected: false, provider: this.id, url };
    }

    // ChatGPT conversation URLs: /c/<id> or /g/<id>
    const isConversationPage = /\/[cg]\/[a-f0-9-]+/i.test(url);

    const messages = findElements(document, CHATGPT_SELECTORS.messageGroup);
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

    const messageElements = findElements(document, CHATGPT_SELECTORS.messageGroup);

    if (messageElements.length === 0) {
      warnings.push({
        code: 'NO_MESSAGES',
        message: 'No message elements found. The conversation may not be fully loaded.',
      });
    }

    messageElements.forEach((el, index) => {
      let role = detectRole(el, CHATGPT_SELECTORS.userMessage, CHATGPT_SELECTORS.assistantMessage);

      // ChatGPT-specific: check data-message-author-role on the element itself or children
      if (role === 'unknown') {
        const roleEl = el.querySelector('[data-message-author-role]') ?? el.closest('[data-message-author-role]');
        if (roleEl) {
          const r = roleEl.getAttribute('data-message-author-role');
          if (r === 'user') role = 'user';
          else if (r === 'assistant') role = 'assistant';
          else if (r === 'system') role = 'system';
          else if (r === 'tool') role = 'tool';
        }
      }

      // Find content
      const contentEl = findFirstElement(el, CHATGPT_SELECTORS.messageContent) ?? el;

      // Extract code blocks
      const codeBlocks: Array<{ language?: string; content: string }> = [];
      const codeElements = findElements(contentEl, CHATGPT_SELECTORS.codeBlock);

      for (const codeEl of codeElements) {
        const code = codeEl.querySelector('code') ?? codeEl;
        const content = code.textContent?.trim() ?? '';
        if (!content) continue;

        let language: string | undefined;
        const cls = code.className ?? '';
        if (typeof cls === 'string') {
          const match = cls.match(/(?:language|lang)-(\w+)|hljs\s+(\w+)/i);
          language = match?.[1] ?? match?.[2];
        }

        // ChatGPT: check the code block header for language label
        const blockWrapper = codeEl.closest('div[class*="code"]');
        if (!language && blockWrapper) {
          const headerSpan = blockWrapper.querySelector('span');
          const headerText = headerSpan?.textContent?.trim();
          if (headerText && headerText.length < 30) {
            language = headerText.toLowerCase();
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
    let lastMessageCount = findElements(document, CHATGPT_SELECTORS.messageGroup).length;

    const container = findFirstElement(document, CHATGPT_SELECTORS.conversationContainer)
      ?? document.querySelector('main')
      ?? document.body;

    this.observer = new MutationObserver(() => {
      if (debounceTimer) clearTimeout(debounceTimer);

      debounceTimer = setTimeout(() => {
        const currentCount = findElements(document, CHATGPT_SELECTORS.messageGroup).length;

        if (currentCount > lastMessageCount) {
          callback({
            type: 'new_message',
            timestamp: new Date().toISOString(),
            messageSequence: currentCount - 1,
          });
        }

        lastMessageCount = currentCount;
      }, 500);
    });

    this.observer.observe(container, {
      childList: true,
      subtree: true,
      characterData: false,
    });

    log.info('Started observing ChatGPT conversation');

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      this.observer?.disconnect();
      this.observer = null;
      log.info('Stopped observing ChatGPT conversation');
    };
  }

  async getComposer(): Promise<ComposerHandle | null> {
    const el = findFirstElement(document, CHATGPT_SELECTORS.composer);
    if (!el || !(el instanceof HTMLElement)) return null;

    const isContentEditable = el.getAttribute('contenteditable') === 'true';
    const isTextArea = el instanceof HTMLTextAreaElement;

    return {
      element: el,
      setText(text: string) {
        el.focus();

        if (isContentEditable) {
          // ChatGPT uses a ProseMirror/contenteditable editor
          el.innerHTML = '';
          // Split into paragraphs for contenteditable
          const paragraphs = text.split('\n');
          for (const para of paragraphs) {
            const p = document.createElement('p');
            p.textContent = para || '\u200B'; // Zero-width space for empty lines
            el.appendChild(p);
          }
          el.dispatchEvent(new Event('input', { bubbles: true }));
        } else if (isTextArea) {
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
        } else if (isTextArea) {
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
      throw new Error('ChatGPT composer not found. Is a conversation open?');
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

    if (options?.autoSend) {
      await sleep(300);
      const sendBtn = findFirstElement(document, CHATGPT_SELECTORS.sendButton);
      if (sendBtn instanceof HTMLElement) {
        sendBtn.click();
      }
    }

    log.info('Prompt injected into ChatGPT composer');
  }

  getSelectors(): SelectorRegistry {
    return CHATGPT_SELECTORS;
  }

  // ── Private Helpers ──

  private getTitle(): string | undefined {
    const el = findFirstElement(document, CHATGPT_SELECTORS.conversationTitle);
    const text = el?.textContent?.trim();
    if (text && text.length > 0 && text !== 'ChatGPT') return text;

    // Fallback to document title, strip "ChatGPT" prefix
    const docTitle = document.title.replace(/^ChatGPT\s*[-–—]?\s*/i, '').trim();
    return docTitle.length > 0 ? docTitle : undefined;
  }

  private getModel(): string | undefined {
    const el = findFirstElement(document, CHATGPT_SELECTORS.modelIndicator);
    return el?.textContent?.trim() || undefined;
  }

  private extractConversationIdFromUrl(url: string): string | undefined {
    const match = url.match(/\/[cg]\/([a-f0-9-]+)/i);
    return match?.[1];
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
