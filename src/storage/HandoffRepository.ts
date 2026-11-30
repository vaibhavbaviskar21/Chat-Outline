// ============================================================
// AI Context Bridge — Handoff Repository
// CRUD operations for handoff packages in IndexedDB
// ============================================================

import { getDB, promisify } from './indexeddb';
import { STORES } from './schema';
import type { HandoffRecord } from '@/types/handoff';
import { Logger } from '@/core/logging/Logger';

const log = new Logger('HandoffRepo');

export async function saveHandoff(handoff: HandoffRecord): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(STORES.HANDOFFS, 'readwrite');
  const store = tx.objectStore(STORES.HANDOFFS);
  store.put(handoff);

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  log.info(`Saved handoff ${handoff.id} for conversation ${handoff.conversationId}`);
}

export async function getHandoff(id: string): Promise<HandoffRecord | null> {
  const db = await getDB();
  const tx = db.transaction(STORES.HANDOFFS, 'readonly');
  const store = tx.objectStore(STORES.HANDOFFS);
  const result = await promisify<HandoffRecord | undefined>(store.get(id));
  return result ?? null;
}

export async function getHandoffsForConversation(conversationId: string): Promise<HandoffRecord[]> {
  const db = await getDB();
  const tx = db.transaction(STORES.HANDOFFS, 'readonly');
  const store = tx.objectStore(STORES.HANDOFFS);
  const index = store.index('conversationId');
  const results = await promisify<HandoffRecord[]>(index.getAll(conversationId));
  return results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function getAllHandoffs(): Promise<HandoffRecord[]> {
  const db = await getDB();
  const tx = db.transaction(STORES.HANDOFFS, 'readonly');
  const store = tx.objectStore(STORES.HANDOFFS);
  const results = await promisify<HandoffRecord[]>(store.getAll());
  return results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function deleteHandoff(id: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(STORES.HANDOFFS, 'readwrite');
  const store = tx.objectStore(STORES.HANDOFFS);
  store.delete(id);

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  log.info(`Deleted handoff ${id}`);
}

export async function deleteHandoffsForConversation(conversationId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(STORES.HANDOFFS, 'readwrite');
  const store = tx.objectStore(STORES.HANDOFFS);
  const index = store.index('conversationId');
  const keys = await promisify<IDBValidKey[]>(index.getAllKeys(conversationId));

  for (const key of keys) {
    store.delete(key);
  }

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  log.info(`Deleted all handoffs for conversation ${conversationId}`);
}
