// ============================================================
// AI Context Bridge — Settings Repository
// Typed settings management backed by IndexedDB
// ============================================================

import { getDB, promisify } from './indexeddb';
import { STORES, DEFAULT_SETTINGS, type AppSettings } from './schema';
import { Logger } from '@/core/logging/Logger';

const log = new Logger('SettingsRepo');

const SETTINGS_KEY = 'app_settings';

interface SettingsRecord {
  key: string;
  value: AppSettings;
}

let settingsCache: AppSettings | null = null;

export async function getSettings(): Promise<AppSettings> {
  if (settingsCache) return { ...settingsCache };

  const db = await getDB();
  const tx = db.transaction(STORES.SETTINGS, 'readonly');
  const store = tx.objectStore(STORES.SETTINGS);
  const record = await promisify<SettingsRecord | undefined>(store.get(SETTINGS_KEY));

  if (!record) {
    settingsCache = { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS };
  }

  // Merge with defaults to handle new settings added in upgrades
  settingsCache = { ...DEFAULT_SETTINGS, ...record.value };
  return { ...settingsCache };
}

export async function updateSettings(updates: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings();
  const updated: AppSettings = { ...current, ...updates };

  const db = await getDB();
  const tx = db.transaction(STORES.SETTINGS, 'readwrite');
  const store = tx.objectStore(STORES.SETTINGS);

  const record: SettingsRecord = { key: SETTINGS_KEY, value: updated };
  store.put(record);

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  settingsCache = updated;
  log.debug('Settings updated');

  return { ...updated };
}

export async function resetSettings(): Promise<AppSettings> {
  const db = await getDB();
  const tx = db.transaction(STORES.SETTINGS, 'readwrite');
  const store = tx.objectStore(STORES.SETTINGS);

  const record: SettingsRecord = { key: SETTINGS_KEY, value: DEFAULT_SETTINGS };
  store.put(record);

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  settingsCache = { ...DEFAULT_SETTINGS };
  log.info('Settings reset to defaults');

  return { ...DEFAULT_SETTINGS };
}

export function clearSettingsCache(): void {
  settingsCache = null;
}
