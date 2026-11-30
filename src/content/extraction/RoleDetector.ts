// ============================================================
// AI Context Bridge — Role Detector
// Determines message role from DOM context
// ============================================================

import type { MessageRole } from '@/types/conversation';
import type { SelectorStrategy } from '@/types/provider';

/**
 * Detect the role of a message element using layered strategies.
 */
export function detectRole(
  element: Element,
  userSelectors: SelectorStrategy[],
  assistantSelectors: SelectorStrategy[]
): MessageRole {
  // Strategy 1: Check data attributes directly
  const roleAttr = element.getAttribute('data-message-author-role') ||
    element.getAttribute('data-role') ||
    element.getAttribute('data-is-human') ||
    element.getAttribute('data-is-assistant');

  if (roleAttr) {
    if (roleAttr === 'user' || roleAttr === 'human' || roleAttr === 'true' && element.hasAttribute('data-is-human')) {
      return 'user';
    }
    if (roleAttr === 'assistant' || roleAttr === 'true' && element.hasAttribute('data-is-assistant')) {
      return 'assistant';
    }
    if (roleAttr === 'system') return 'system';
    if (roleAttr === 'tool') return 'tool';
  }

  // Strategy 2: Check ARIA roles / labels
  const ariaLabel = element.getAttribute('aria-label')?.toLowerCase() ?? '';
  if (ariaLabel.includes('user') || ariaLabel.includes('human') || ariaLabel.includes('you')) {
    return 'user';
  }
  if (ariaLabel.includes('assistant') || ariaLabel.includes('claude') || ariaLabel.includes('chatgpt') || ariaLabel.includes('gpt')) {
    return 'assistant';
  }

  // Strategy 3: Check if element matches user/assistant selectors
  const sortedUser = [...userSelectors].sort((a, b) => a.priority - b.priority);
  for (const strategy of sortedUser) {
    if (element.matches(strategy.selector) || element.querySelector(strategy.selector)) {
      return 'user';
    }
  }

  const sortedAssistant = [...assistantSelectors].sort((a, b) => a.priority - b.priority);
  for (const strategy of sortedAssistant) {
    if (element.matches(strategy.selector) || element.querySelector(strategy.selector)) {
      return 'assistant';
    }
  }

  // Strategy 4: Heuristic — check class names
  const cls = element.className;
  if (typeof cls === 'string') {
    const lower = cls.toLowerCase();
    if (lower.includes('human') || lower.includes('user')) return 'user';
    if (lower.includes('assistant') || lower.includes('bot') || lower.includes('ai') || lower.includes('claude') || lower.includes('gpt')) return 'assistant';
  }

  // Strategy 5: Check parent / ancestor elements
  const parent = element.closest('[data-message-author-role]');
  if (parent && parent !== element) {
    const parentRole = parent.getAttribute('data-message-author-role');
    if (parentRole === 'user') return 'user';
    if (parentRole === 'assistant') return 'assistant';
  }

  return 'unknown';
}

/**
 * Infer roles for a sequence of messages using alternating pattern.
 * Falls back to: first=user, then alternating user/assistant.
 * Only applies when role detection failed for some messages.
 */
export function inferRolesFromPattern(
  roles: MessageRole[]
): MessageRole[] {
  const result = [...roles];

  // Find the first known role to determine the starting pattern
  const firstKnownIndex = result.findIndex((r) => r !== 'unknown');
  let expectedRole: MessageRole;

  if (firstKnownIndex === -1) {
    // No known roles — assume user starts
    expectedRole = 'user';
  } else {
    // Work backwards from first known role
    const firstKnown = result[firstKnownIndex]!;
    expectedRole = firstKnownIndex % 2 === 0 ? firstKnown : (firstKnown === 'user' ? 'assistant' : 'user');
  }

  for (let i = 0; i < result.length; i++) {
    if (result[i] === 'unknown') {
      result[i] = expectedRole;
    }
    expectedRole = result[i] === 'user' ? 'assistant' : 'user';
  }

  return result;
}
