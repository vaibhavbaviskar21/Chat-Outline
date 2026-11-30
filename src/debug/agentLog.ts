const DEBUG_INGEST = 'http://127.0.0.1:7454/ingest';
const SESSION_ID = 'legacy-local-debug';
export const DEBUG_STORAGE_KEY = 'legacy_debug_logs';

export interface AgentLogPayload {
  location: string;
  message: string;
  data?: Record<string, unknown>;
  hypothesisId?: string;
  runId?: string;
}

/** Relay debug logs through the background service worker (extension pages cannot fetch localhost). */
export function agentLog(payload: AgentLogPayload): void {
  const entry = {
    sessionId: SESSION_ID,
    ...payload,
    timestamp: Date.now(),
  };

  try {
    chrome.runtime.sendMessage({ action: '_AGENT_DEBUG_LOG', payload: entry }).catch(() => {
      postDirect(entry);
    });
  } catch {
    postDirect(entry);
  }
}

/** Content scripts may fetch localhost via host_permissions (not blocked by extension_pages CSP). */
export function postDirect(entry: Record<string, unknown>): void {
  fetch(DEBUG_INGEST, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Debug-Session-Id': SESSION_ID,
    },
    body: JSON.stringify(entry),
  }).catch(() => {});
}

/** Service worker / side panel: persist to storage; content script flushes to relay file. */
const AI_TAB_URLS = [
  'https://claude.ai/*',
  'https://www.claude.ai/*',
  'https://chat.openai.com/*',
  'https://chatgpt.com/*',
];

export function postAgentLogFromBackground(entry: Record<string, unknown>): void {
  appendDebugLog(entry).catch(() => {});
  broadcastLogToAiTabs(entry);
}

/** Write log entry to relay file via any open AI tab's content script. */
function broadcastLogToAiTabs(entry: Record<string, unknown>): void {
  chrome.tabs.query({ url: AI_TAB_URLS }, (tabs) => {
    for (const tab of tabs) {
      if (!tab.id) continue;
      chrome.tabs.sendMessage(tab.id, { action: '_AGENT_DEBUG_LOG_DIRECT', payload: entry }).catch(() => {});
    }
  });
}

export async function appendDebugLog(entry: Record<string, unknown>): Promise<void> {
  const result = await chrome.storage.local.get(DEBUG_STORAGE_KEY);
  const logs = (result[DEBUG_STORAGE_KEY] as Record<string, unknown>[]) ?? [];
  logs.push(entry);
  await chrome.storage.local.set({ [DEBUG_STORAGE_KEY]: logs.slice(-200) });
}

/** Flush buffered logs from storage to the local relay (called from content scripts). */
export async function flushDebugLogsToRelay(): Promise<number> {
  const result = await chrome.storage.local.get(DEBUG_STORAGE_KEY);
  const logs = (result[DEBUG_STORAGE_KEY] as Record<string, unknown>[]) ?? [];
  if (logs.length === 0) return 0;

  for (const entry of logs) {
    postDirect(entry);
  }
  await chrome.storage.local.remove(DEBUG_STORAGE_KEY);
  return logs.length;
}
