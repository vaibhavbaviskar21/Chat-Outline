const REINJECT_ID = 'ai-context-bridge-reinject';

const AI_URL_PATTERNS = [
  'https://claude.ai/*',
  'https://www.claude.ai/*',
  'https://chatgpt.com/*',
  'https://www.chatgpt.com/*',
  'https://chat.openai.com/*',
];

/** True when the tab has no listening content script (common after extension reload). */
export function isContentScriptDisconnected(): boolean {
  const msg = chrome.runtime.lastError?.message ?? '';
  return msg.includes('Could not establish connection') || msg.includes('Receiving end does not exist');
}

let reinjectPromise: Promise<void> | null = null;

/** Re-register the content script so Chrome injects it into open matching tabs. */
function reinjectContentScript(): Promise<void> {
  if (reinjectPromise) return reinjectPromise;

  reinjectPromise = (async () => {
    try {
      await chrome.scripting.unregisterContentScripts({ ids: [REINJECT_ID] });
    } catch {
      // Not registered yet
    }

    await chrome.scripting.registerContentScripts([
      {
        id: REINJECT_ID,
        matches: AI_URL_PATTERNS,
        js: ['content/index.js'],
        runAt: 'document_idle',
        persistAcrossSessions: false,
      },
    ]);
  })().finally(() => {
    reinjectPromise = null;
  });

  return reinjectPromise;
}

const MAX_ATTEMPTS = 4;
const RETRY_DELAY_MS = 350;

/**
 * Send a message to a tab's content script. Re-registers the content script
 * on the first disconnect (after extension reload) instead of executeScript.
 */
export function sendTabMessage<TResponse = Record<string, unknown>>(
  tabId: number,
  message: Record<string, unknown>,
  callback: (response: TResponse | undefined) => void,
  attempt = 0
): void {
  chrome.tabs.sendMessage(tabId, message, (response) => {
    if (isContentScriptDisconnected()) {
      if (attempt === 0) {
        reinjectContentScript()
          .then(() => {
            setTimeout(
              () => sendTabMessage(tabId, message, callback, attempt + 1),
              RETRY_DELAY_MS
            );
          })
          .catch(() => callback(undefined));
        return;
      }

      if (attempt < MAX_ATTEMPTS) {
        setTimeout(
          () => sendTabMessage(tabId, message, callback, attempt + 1),
          RETRY_DELAY_MS
        );
        return;
      }

      callback(undefined);
      return;
    }

    callback(response as TResponse);
  });
}

