// ============================================================
// AI Context Bridge — ChatGPT Selector Registry
// Layered DOM selector strategies for chatgpt.com / chat.openai.com
// ============================================================

import type { SelectorRegistry } from '@/types/provider';

/**
 * ChatGPT DOM selectors — same layered strategy approach as Claude.
 * Isolated for easy maintenance when OpenAI changes their frontend.
 */
export const CHATGPT_SELECTORS: SelectorRegistry = {
  conversationContainer: [
    {
      name: 'ChatGPT main thread container',
      priority: 1,
      selector: '[role="presentation"] .flex.flex-col',
      type: 'semantic',
    },
    {
      name: 'ChatGPT conversation thread',
      priority: 2,
      selector: 'main div[class*="react-scroll"]',
      type: 'structural',
    },
    {
      name: 'ChatGPT message list',
      priority: 3,
      selector: 'main .overflow-y-auto',
      type: 'heuristic',
    },
  ],

  messageGroup: [
    {
      name: 'ChatGPT message data attrs',
      priority: 1,
      selector: '[data-testid*="conversation-turn"], article[data-testid]',
      type: 'semantic',
    },
    {
      name: 'ChatGPT article message groups',
      priority: 2,
      selector: 'article[class*="group"]',
      type: 'structural',
    },
    {
      name: 'ChatGPT turn containers',
      priority: 3,
      selector: 'div[data-message-author-role]',
      type: 'semantic',
    },
    {
      name: 'ChatGPT fallback message divs',
      priority: 4,
      selector: 'main [class*="agent-turn"], main [class*="user-turn"]',
      type: 'heuristic',
    },
  ],

  userMessage: [
    {
      name: 'ChatGPT user role data attr',
      priority: 1,
      selector: '[data-message-author-role="user"]',
      type: 'semantic',
    },
    {
      name: 'ChatGPT user turn class',
      priority: 2,
      selector: 'div[class*="user-turn"], article[class*="user"]',
      type: 'heuristic',
    },
  ],

  assistantMessage: [
    {
      name: 'ChatGPT assistant role data attr',
      priority: 1,
      selector: '[data-message-author-role="assistant"]',
      type: 'semantic',
    },
    {
      name: 'ChatGPT agent turn class',
      priority: 2,
      selector: 'div[class*="agent-turn"], article[class*="assistant"]',
      type: 'heuristic',
    },
  ],

  messageContent: [
    {
      name: 'ChatGPT markdown body',
      priority: 1,
      selector: '.markdown.prose, [class*="markdown"][class*="prose"]',
      type: 'structural',
    },
    {
      name: 'ChatGPT message content div',
      priority: 2,
      selector: 'div[class*="message-content"], div[data-message-content]',
      type: 'heuristic',
    },
    {
      name: 'ChatGPT whitespace-pre-wrap content',
      priority: 3,
      selector: 'div[class*="whitespace-pre-wrap"]',
      type: 'heuristic',
    },
  ],

  codeBlock: [
    {
      name: 'Standard pre>code',
      priority: 1,
      selector: 'pre code',
      type: 'semantic',
    },
    {
      name: 'ChatGPT code block wrapper',
      priority: 2,
      selector: 'div[class*="code-block"], pre[class*="!overflow"]',
      type: 'structural',
    },
    {
      name: 'ChatGPT syntax highlighted code',
      priority: 3,
      selector: 'pre code[class*="language-"], pre code[class*="hljs"]',
      type: 'heuristic',
    },
  ],

  composer: [
    {
      name: 'ChatGPT prompt textarea by id',
      priority: 1,
      selector: '#prompt-textarea, textarea[id="prompt-textarea"]',
      type: 'semantic',
    },
    {
      name: 'ChatGPT contenteditable prompt',
      priority: 2,
      selector: '[contenteditable="true"][id="prompt-textarea"]',
      type: 'semantic',
    },
    {
      name: 'ChatGPT ProseMirror editor',
      priority: 3,
      selector: '.ProseMirror[contenteditable]',
      type: 'structural',
    },
    {
      name: 'ChatGPT textarea fallback',
      priority: 4,
      selector: 'textarea[placeholder*="Message"], textarea[data-id="root"]',
      type: 'heuristic',
    },
  ],

  sendButton: [
    {
      name: 'ChatGPT send button data-testid',
      priority: 1,
      selector: 'button[data-testid="send-button"]',
      type: 'semantic',
    },
    {
      name: 'ChatGPT send button aria',
      priority: 2,
      selector: 'button[aria-label="Send prompt"], button[aria-label*="Send"]',
      type: 'semantic',
    },
    {
      name: 'ChatGPT submit button form',
      priority: 3,
      selector: 'form button[type="submit"], form button:has(svg)',
      type: 'structural',
    },
  ],

  conversationTitle: [
    {
      name: 'ChatGPT conversation title heading',
      priority: 1,
      selector: 'h1[class*="title"], [data-testid="conversation-title"]',
      type: 'semantic',
    },
    {
      name: 'ChatGPT active nav item',
      priority: 2,
      selector: 'nav a[class*="active"] .truncate, nav li[class*="active"] .truncate',
      type: 'structural',
    },
    {
      name: 'ChatGPT document title fallback',
      priority: 3,
      selector: 'head title',
      type: 'heuristic',
      validate: (el) => {
        const text = el.textContent ?? '';
        return text.length > 0 && !text.includes('ChatGPT');
      },
    },
  ],

  modelIndicator: [
    {
      name: 'ChatGPT model switcher',
      priority: 1,
      selector: 'button[data-testid="model-switcher"], [aria-label*="Model"]',
      type: 'semantic',
    },
    {
      name: 'ChatGPT model badge',
      priority: 2,
      selector: 'span[class*="model"], div[class*="model-slug"]',
      type: 'heuristic',
    },
  ],
};
