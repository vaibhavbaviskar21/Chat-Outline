// ============================================================
// AI Context Bridge — Claude Selector Registry
// Layered DOM selector strategies for claude.ai
// Priority: semantic/accessibility → stable structures → heuristics
// ============================================================

import type { SelectorRegistry } from '@/types/provider';

/**
 * Claude.ai DOM selectors — isolated so DOM changes only require
 * updating this file. Each key has multiple strategies tried in
 * priority order (lower priority number = tried first).
 *
 * Strategy types:
 * - 'semantic': ARIA roles, data attributes, accessibility attrs
 * - 'structural': Stable DOM structure patterns
 * - 'heuristic': Class/tag-based fallbacks that are more fragile
 */
export const CLAUDE_SELECTORS: SelectorRegistry = {
  conversationContainer: [
    {
      name: 'Claude conversation role region',
      priority: 1,
      selector: '[role="main"] .flex-1',
      type: 'semantic',
    },
    {
      name: 'Claude conversation container div',
      priority: 2,
      selector: 'div[class*="conversation"]',
      type: 'structural',
    },
    {
      name: 'Claude main content area',
      priority: 3,
      selector: 'main .overflow-y-auto',
      type: 'heuristic',
    },
  ],

  messageGroup: [
    {
      name: 'Claude message group data attr',
      priority: 1,
      selector: '[data-testid*="message"], [data-test*="message"]',
      type: 'semantic',
    },
    {
      name: 'Claude conversation turn containers',
      priority: 2,
      selector: 'div[class*="claude-message"], div[class*="human-message"]',
      type: 'structural',
    },
    {
      name: 'Claude message blocks by grid',
      priority: 3,
      selector: '.grid > div[class*="col-start"]',
      type: 'heuristic',
    },
    {
      name: 'Claude generic message blocks',
      priority: 4,
      selector: 'div.font-claude-message, div[class*="Message"]',
      type: 'heuristic',
    },
  ],

  userMessage: [
    {
      name: 'Claude user role indicator',
      priority: 1,
      selector: '[data-testid="human-turn"], [data-is-human]',
      type: 'semantic',
    },
    {
      name: 'Claude user message by class',
      priority: 2,
      selector: 'div[class*="human"], div[class*="user"]',
      type: 'structural',
    },
  ],

  assistantMessage: [
    {
      name: 'Claude assistant role indicator',
      priority: 1,
      selector: '[data-testid="assistant-turn"], [data-is-assistant]',
      type: 'semantic',
    },
    {
      name: 'Claude assistant message by class',
      priority: 2,
      selector: 'div[class*="assistant"], div[class*="claude"]',
      type: 'structural',
    },
  ],

  messageContent: [
    {
      name: 'Claude message content prose',
      priority: 1,
      selector: '.prose, [class*="prose"]',
      type: 'structural',
    },
    {
      name: 'Claude markdown rendered content',
      priority: 2,
      selector: '[class*="markdown"], [class*="Markdown"]',
      type: 'heuristic',
    },
    {
      name: 'Claude message body div',
      priority: 3,
      selector: 'div[class*="message-content"], div[class*="MessageContent"]',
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
      name: 'Claude code block container',
      priority: 2,
      selector: 'pre[class*="code"], div[class*="code-block"]',
      type: 'structural',
    },
    {
      name: 'Syntax highlighted pre',
      priority: 3,
      selector: 'pre[class*="highlight"], pre[class*="shiki"], pre[class*="prism"]',
      type: 'heuristic',
    },
  ],

  composer: [
    {
      name: 'Claude contenteditable composer',
      priority: 1,
      selector: '[contenteditable="true"][role="textbox"]',
      type: 'semantic',
    },
    {
      name: 'Claude ProseMirror editor',
      priority: 2,
      selector: '.ProseMirror[contenteditable]',
      type: 'structural',
    },
    {
      name: 'Claude textarea fallback',
      priority: 3,
      selector: 'textarea[placeholder*="message"], textarea[placeholder*="Reply"]',
      type: 'heuristic',
    },
    {
      name: 'Claude fieldset contenteditable',
      priority: 4,
      selector: 'fieldset [contenteditable="true"]',
      type: 'heuristic',
    },
  ],

  sendButton: [
    {
      name: 'Claude send button aria',
      priority: 1,
      selector: 'button[aria-label="Send message"], button[aria-label*="Send"]',
      type: 'semantic',
    },
    {
      name: 'Claude send button by position',
      priority: 2,
      selector: 'fieldset button[type="button"]:last-of-type',
      type: 'structural',
    },
  ],

  conversationTitle: [
    {
      name: 'Claude conversation title heading',
      priority: 1,
      selector: 'h1[class*="conversation"], [data-testid="conversation-title"]',
      type: 'semantic',
    },
    {
      name: 'Claude sidebar active item',
      priority: 2,
      selector: 'nav a[aria-current="page"] span, nav a[class*="active"] span',
      type: 'structural',
    },
    {
      name: 'Claude title header',
      priority: 3,
      selector: 'header h1, header [class*="title"]',
      type: 'heuristic',
    },
  ],

  modelIndicator: [
    {
      name: 'Claude model selector button',
      priority: 1,
      selector: 'button[data-testid="model-selector"], [aria-label*="model"]',
      type: 'semantic',
    },
    {
      name: 'Claude model display',
      priority: 2,
      selector: '[class*="model-name"], [class*="ModelName"]',
      type: 'heuristic',
    },
  ],
};
