// ============================================================
// AI Context Bridge — Service Worker
// Entry point for background scripts
// ============================================================

import { Logger } from '@/core/logging/Logger';
import { setupMessageRouter } from './message-router';

const log = new Logger('ServiceWorker');

function setupContextMenu(): void {
  if (!chrome.contextMenus?.create || !chrome.contextMenus?.onClicked) {
    log.warn('contextMenus API unavailable — remove and re-add the extension to grant permissions');
    return;
  }

  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === 'capture_context' && tab?.id) {
      chrome.sidePanel.open({ windowId: tab.windowId });
    }
  });

  chrome.runtime.onInstalled.addListener((details) => {
    log.info(`Extension installed: ${details.reason}`);

    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'capture_context',
        title: 'Capture AI Context',
        contexts: ['page', 'selection'],
        documentUrlPatterns: [
          'https://claude.ai/*',
          'https://www.claude.ai/*',
          'https://chatgpt.com/*',
          'https://www.chatgpt.com/*',
          'https://chat.openai.com/*',
        ],
      });
    });
  });
}

setupContextMenu();

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
setupMessageRouter();

log.info('Service worker loaded');
