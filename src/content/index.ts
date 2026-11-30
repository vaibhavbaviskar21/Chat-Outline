// ============================================================
// AI Context Bridge — Content Script Entry Point
// Initializes adapter, listens for background messages,
// and manages local observers.
// ============================================================

import { ProviderRegistry } from '@/providers/ProviderRegistry';
import { ClaudeAdapter } from './claude/ClaudeAdapter';
import { ChatGPTAdapter } from './chatgpt/ChatGPTAdapter';
import { extractConversation } from './extraction/ExtractionEngine';
import { injectResumePrompt } from './injection/PromptInjector';
import type { ExtensionMessage } from '@/types/messages';
import { Logger } from '@/core/logging/Logger';

const log = new Logger('ContentScript');
const registry = new ProviderRegistry();

registry.register(new ClaudeAdapter());
registry.register(new ChatGPTAdapter());

let activeAdapter = registry.getAdapter(window.location.href);
let unsubscribeObserver: (() => void) | null = null;

let lastUrl = window.location.href;
new MutationObserver(() => {
  const currentUrl = window.location.href;
  if (currentUrl !== lastUrl) {
    lastUrl = currentUrl;
    handleNavigation(currentUrl);
  }
}).observe(document.body, { childList: true, subtree: true });

function handleNavigation(url: string) {
  log.info(`Navigation detected: ${url}`);
  activeAdapter = registry.getAdapter(url);

  chrome.runtime.sendMessage({
    action: 'CONVERSATION_CHANGED',
    payload: { type: 'navigation', timestamp: new Date().toISOString() },
  });

  if (unsubscribeObserver && activeAdapter) {
    startObserving();
  }
}

function startObserving() {
  if (unsubscribeObserver) unsubscribeObserver();
  if (!activeAdapter) return;

  unsubscribeObserver = activeAdapter.observeConversation((event) => {
    chrome.runtime.sendMessage({
      action: 'CONVERSATION_CHANGED',
      payload: event,
    });
  });
}

function stopObserving() {
  if (unsubscribeObserver) {
    unsubscribeObserver();
    unsubscribeObserver = null;
  }
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage<any>, _sender, sendResponse) => {
  if (!activeAdapter) {
    if (message.action === 'PING') sendResponse({ status: 'inactive' });
    else sendResponse({ error: 'No active provider adapter for this URL' });
    return true;
  }

  log.debug(`Received message: ${message.action}`);

  switch (message.action) {
    case 'PING':
      sendResponse({ status: 'active', provider: activeAdapter.id });
      break;

    case 'DETECT_PROVIDER':
      activeAdapter.detectConversation().then((detection) => {
        sendResponse({ payload: { detection } });
      });
      return true;

    case 'EXTRACT_CONVERSATION':
      extractConversation(activeAdapter, message.payload)
        .then((conversation) => {
          sendResponse({ payload: { conversation } });
        })
        .catch((err) => {
          sendResponse({ error: err.message });
        });
      return true;

    case 'INJECT_PROMPT': {
      const { prompt, clearFirst, autoSend } = message.payload;
      injectResumePrompt(activeAdapter, prompt, { clearFirst, autoSend }).then((success) => {
        if (success) sendResponse({ payload: { success: true } });
        else sendResponse({ error: 'Injection failed' });
      });
      return true;
    }

    case 'START_OBSERVING':
      startObserving();
      sendResponse({ payload: { success: true } });
      break;

    case 'STOP_OBSERVING':
      stopObserving();
      sendResponse({ payload: { success: true } });
      break;

    default:
      log.warn(`Unknown action: ${message.action}`);
      sendResponse({ error: 'Unknown action' });
  }

  return false;
});

log.info('AI Context Bridge content script loaded');
