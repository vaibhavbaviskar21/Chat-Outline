// ============================================================
// AI Context Bridge — IndexedDB Schema & Migrations
// Defines object stores, indexes, and versioned migrations
// ============================================================

export const DB_NAME = 'ai_context_bridge';
export const DB_VERSION = 1;

// ────────────────────────────────────────────────────────────
// Store Names
// ────────────────────────────────────────────────────────────

export const STORES = {
  CONVERSATIONS: 'conversations',
  MESSAGES: 'messages',
  HANDOFFS: 'handoffs',
  ATTACHMENTS: 'attachments',
  SETTINGS: 'settings',
  SESSIONS: 'sessions',
} as const;

export type StoreName = (typeof STORES)[keyof typeof STORES];

// ────────────────────────────────────────────────────────────
// Settings Defaults
// ────────────────────────────────────────────────────────────

export interface AppSettings {
  // General
  autoCapture: boolean;
  autoSave: boolean;
  autoHandoffWarning: boolean;
  retentionDays: number;

  // Privacy
  localOnlyMode: boolean;
  encryptLocalDb: boolean;
  secretScanning: boolean;
  automaticRedaction: boolean;

  // Summarization
  summarizationMode: 'local' | 'anthropic' | 'openai' | 'custom';
  apiKeyAnthropic?: string;
  apiKeyOpenai?: string;
  customApiUrl?: string;

  // Context
  recentMessagesToPreserve: number;
  maxHandoffTokens: number;
  compressionLevel: 'light' | 'moderate' | 'aggressive';

  // Health thresholds
  safeThreshold: number;
  largeThreshold: number;
  veryLargeThreshold: number;
  handoffThreshold: number;

  // Logging
  logLevel: 'debug' | 'info' | 'warn' | 'error';
}

export const DEFAULT_SETTINGS: AppSettings = {
  autoCapture: false,
  autoSave: true,
  autoHandoffWarning: true,
  retentionDays: 90,
  localOnlyMode: true,
  encryptLocalDb: false,
  secretScanning: true,
  automaticRedaction: false,
  summarizationMode: 'local',
  recentMessagesToPreserve: 15,
  maxHandoffTokens: 30000,
  compressionLevel: 'moderate',
  safeThreshold: 30000,
  largeThreshold: 60000,
  veryLargeThreshold: 90000,
  handoffThreshold: 100000,
  logLevel: 'warn',
};

// ────────────────────────────────────────────────────────────
// Session Tracking
// ────────────────────────────────────────────────────────────

export interface SessionRecord {
  id: string;
  conversationId: string;
  provider: string;
  startedAt: string;
  lastActiveAt: string;
  url: string;
  messagesCaptured: number;
}

// ────────────────────────────────────────────────────────────
// Migrations
// ────────────────────────────────────────────────────────────

export type MigrationFn = (db: IDBDatabase, transaction: IDBTransaction) => void;

/** Map of version → migration function */
export const MIGRATIONS: Record<number, MigrationFn> = {
  1: (db: IDBDatabase) => {
    // conversations
    const convStore = db.createObjectStore(STORES.CONVERSATIONS, { keyPath: 'id' });
    convStore.createIndex('provider', 'provider', { unique: false });
    convStore.createIndex('updatedAt', 'updatedAt', { unique: false });
    convStore.createIndex('sourceUrl', 'sourceUrl', { unique: false });

    // messages
    const msgStore = db.createObjectStore(STORES.MESSAGES, { keyPath: 'id' });
    msgStore.createIndex('conversationId', 'conversationId', { unique: false });
    msgStore.createIndex('contentHash', 'contentHash', { unique: false });
    msgStore.createIndex('sequence', ['conversationId', 'sequence'], { unique: false });

    // handoffs
    const handoffStore = db.createObjectStore(STORES.HANDOFFS, { keyPath: 'id' });
    handoffStore.createIndex('conversationId', 'conversationId', { unique: false });
    handoffStore.createIndex('createdAt', 'createdAt', { unique: false });

    // attachments
    const attStore = db.createObjectStore(STORES.ATTACHMENTS, { keyPath: 'id' });
    attStore.createIndex('conversationId', 'conversationId', { unique: false });

    // settings (key-value)
    db.createObjectStore(STORES.SETTINGS, { keyPath: 'key' });

    // sessions
    const sessStore = db.createObjectStore(STORES.SESSIONS, { keyPath: 'id' });
    sessStore.createIndex('conversationId', 'conversationId', { unique: false });
    sessStore.createIndex('lastActiveAt', 'lastActiveAt', { unique: false });
  },
};
