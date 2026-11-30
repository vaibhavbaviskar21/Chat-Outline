// ============================================================
// AI Context Bridge — Extraction Engine
// Orchestrates DOM extraction using the active provider adapter
// Handles scroll-assisted capture, dedup, and normalization
// ============================================================

import type { AIProviderAdapter, ExtractionOptions, SelectorStrategy } from '@/types/provider';
import type { RawConversation, RawMessage, ExtractionWarning } from '@/types/conversation';

import { detectRole, inferRolesFromPattern } from './RoleDetector';
import { Logger } from '@/core/logging/Logger';

const log = new Logger('ExtractionEngine');

const DEFAULT_OPTIONS: Required<ExtractionOptions> = {
  scrollAssisted: false,
  maxScrollAttempts: 50,
  scrollThrottleMs: 300,
  includePartial: true,
};

/**
 * Primary extraction interface — given an adapter, extract the conversation.
 */
export async function extractConversation(
  adapter: AIProviderAdapter,
  options?: ExtractionOptions
): Promise<RawConversation> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const warnings: ExtractionWarning[] = [];

  log.info(`Starting extraction with ${adapter.name} adapter`);

  // Scroll up to load older messages if requested
  if (opts.scrollAssisted) {
    await scrollToLoadAll(adapter, opts.maxScrollAttempts, opts.scrollThrottleMs, warnings);
  }

  // Use adapter's native extraction first
  try {
    const raw = await adapter.extractConversation(opts);
    log.info(`Extraction complete: ${raw.messages.length} messages`);
    return raw;
  } catch (error) {
    log.warn('Adapter extraction failed, falling back to generic extraction', error);
    warnings.push({
      code: 'ADAPTER_FALLBACK',
      message: `Primary extraction failed: ${error instanceof Error ? error.message : 'Unknown error'}. Using generic fallback.`,
    });
  }

  // Fallback: generic DOM-based extraction
  return genericExtraction(adapter, warnings, opts.scrollAssisted);
}

/**
 * Generic DOM extraction that works across providers using selector registry.
 */
function genericExtraction(
  adapter: AIProviderAdapter,
  warnings: ExtractionWarning[],
  scrollAssisted: boolean
): RawConversation {
  const selectors = adapter.getSelectors();
  const messages: RawMessage[] = [];

  // Find message groups
  const messageElements = findElements(document, selectors.messageGroup);

  if (messageElements.length === 0) {
    warnings.push({
      code: 'NO_MESSAGES_FOUND',
      message: 'Could not find any message elements in the DOM.',
    });
    return {
      provider: adapter.id,
      title: findTitle(selectors.conversationTitle),
      sourceUrl: window.location.href,
      messages: [],
      model: findModel(selectors.modelIndicator),
      extractedAt: new Date().toISOString(),
      warnings,
      scrollAssisted,
    };
  }

  // Extract each message
  messageElements.forEach((el, index) => {
    const role = detectRole(el, selectors.userMessage, selectors.assistantMessage);

    // Find content within the message
    const contentEl = findFirstElement(el, selectors.messageContent) ?? el;

    const htmlContent = contentEl.innerHTML;
    const textContent = contentEl.textContent?.trim() ?? '';

    // Extract code blocks
    const codeBlocks = extractCodeBlocksFromElement(contentEl, selectors.codeBlock);

    messages.push({
      role,
      htmlContent,
      textContent,
      codeBlocks,
      sequence: index,
      model: findModel(selectors.modelIndicator),
    });
  });

  // Fix unknown roles using alternating pattern
  const roles = messages.map((m) => m.role);
  const inferredRoles = inferRolesFromPattern(roles);
  messages.forEach((m, i) => {
    m.role = inferredRoles[i]!;
  });

  return {
    provider: adapter.id,
    title: findTitle(selectors.conversationTitle),
    sourceUrl: window.location.href,
    messages,
    model: findModel(selectors.modelIndicator),
    extractedAt: new Date().toISOString(),
    warnings,
    scrollAssisted,
  };
}

// ────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────

/**
 * Find elements using layered selector strategies (tried in priority order).
 */
export function findElements(
  root: Document | Element,
  strategies: SelectorStrategy[]
): Element[] {
  const sorted = [...strategies].sort((a, b) => a.priority - b.priority);

  for (const strategy of sorted) {
    try {
      const elements = root.querySelectorAll(strategy.selector);
      const valid = Array.from(elements).filter(
        (el) => !strategy.validate || strategy.validate(el)
      );
      if (valid.length > 0) {
        log.debug(`Found ${valid.length} elements with strategy "${strategy.name}"`);
        return valid;
      }
    } catch {
      // Invalid selector — skip
      log.debug(`Strategy "${strategy.name}" selector failed: ${strategy.selector}`);
    }
  }

  return [];
}

/**
 * Find the first matching element from layered strategies.
 */
export function findFirstElement(
  root: Document | Element,
  strategies: SelectorStrategy[]
): Element | null {
  const sorted = [...strategies].sort((a, b) => a.priority - b.priority);

  for (const strategy of sorted) {
    try {
      const el = root.querySelector(strategy.selector);
      if (el && (!strategy.validate || strategy.validate(el))) {
        return el;
      }
    } catch {
      // Invalid selector — skip
    }
  }

  return null;
}

/**
 * Find conversation title using selector strategies.
 */
function findTitle(strategies: SelectorStrategy[]): string | undefined {
  const el = findFirstElement(document, strategies);
  const text = el?.textContent?.trim();
  return text && text.length > 0 ? text : undefined;
}

/**
 * Find current model using selector strategies.
 */
function findModel(strategies: SelectorStrategy[]): string | undefined {
  const el = findFirstElement(document, strategies);
  const text = el?.textContent?.trim();
  return text && text.length > 0 ? text : undefined;
}

/**
 * Extract code blocks from an element.
 */
function extractCodeBlocksFromElement(
  container: Element,
  strategies: SelectorStrategy[]
): Array<{ language?: string; content: string }> {
  const blocks = findElements(container, strategies);
  return blocks.map((el) => {
    const codeEl = el.querySelector('code') ?? el;
    const cls = codeEl.className ?? '';
    let language: string | undefined;

    if (typeof cls === 'string') {
      const match = cls.match(/(?:language|lang)-(\w+)/i);
      if (match?.[1]) language = match[1];
    }

    return {
      language,
      content: codeEl.textContent?.trim() ?? '',
    };
  }).filter((b) => b.content.length > 0);
}

/**
 * Scroll-assisted capture — scroll to top to load older messages.
 */
async function scrollToLoadAll(
  adapter: AIProviderAdapter,
  maxAttempts: number,
  throttleMs: number,
  warnings: ExtractionWarning[]
): Promise<void> {
  const selectors = adapter.getSelectors();
  const container = findFirstElement(document, selectors.conversationContainer);

  if (!container) {
    warnings.push({
      code: 'SCROLL_NO_CONTAINER',
      message: 'Could not find conversation container for scroll-assisted capture.',
    });
    return;
  }

  let previousMessageCount = findElements(document, selectors.messageGroup).length;
  let attempts = 0;
  let noChangeCount = 0;

  log.info('Starting scroll-assisted capture');

  while (attempts < maxAttempts && noChangeCount < 3) {
    // Scroll to top
    container.scrollTop = 0;
    await sleep(throttleMs);

    const currentCount = findElements(document, selectors.messageGroup).length;

    if (currentCount === previousMessageCount) {
      noChangeCount++;
    } else {
      noChangeCount = 0;
      log.debug(`Scroll loaded more messages: ${previousMessageCount} → ${currentCount}`);
    }

    previousMessageCount = currentCount;
    attempts++;
  }

  if (attempts >= maxAttempts) {
    warnings.push({
      code: 'SCROLL_MAX_ATTEMPTS',
      message: `Reached maximum scroll attempts (${maxAttempts}). Some older messages may not have been loaded.`,
    });
  }

  // Scroll back to bottom
  container.scrollTop = container.scrollHeight;
  log.info(`Scroll-assisted capture complete after ${attempts} attempts`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
