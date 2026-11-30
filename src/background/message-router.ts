// ============================================================
// AI Context Bridge — Message Router
// Handles messages from popup, side panel, and content scripts
// ============================================================

import type { ExtensionMessage } from '@/types/messages';
import { Logger } from '@/core/logging/Logger';
import { saveConversation } from '@/storage/ConversationRepository';

const log = new Logger('MessageRouter');

export function setupMessageRouter() {
  chrome.runtime.onMessage.addListener((message: ExtensionMessage<any>, sender, sendResponse) => {
    log.debug(`Received message from ${sender.tab ? 'content script' : 'extension page'}: ${message.action}`);

    switch (message.action) {
      case 'OPEN_SIDE_PANEL':
        if (sender.tab?.windowId) {
          chrome.sidePanel.open({ windowId: sender.tab.windowId });
        } else {
          chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            const windowId = tabs[0]?.windowId;
            if (windowId) chrome.sidePanel.open({ windowId });
          });
        }
        sendResponse({ payload: { success: true } });
        break;

      case 'EXTRACTION_COMPLETE':
        if (message.payload?.conversation) {
          saveConversation(message.payload.conversation)
            .then(() => log.info('Background saved conversation'))
            .catch((err) => log.error('Failed to save conversation', err));
        }
        break;
    }

    return false;
  });
}
