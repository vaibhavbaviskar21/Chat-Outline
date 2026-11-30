// ============================================================
// AI Context Bridge — IndexedDB Manager
// Database initialization, connection, and transaction helpers
// ============================================================

import { DB_NAME, DB_VERSION, MIGRATIONS, type StoreName } from './schema';
import { Logger } from '@/core/logging/Logger';

const log = new Logger('IndexedDB');

let dbInstance: IDBDatabase | null = null;
let dbInitPromise: Promise<IDBDatabase> | null = null;

/**
 * Initialize or return the existing database connection.
 * Runs versioned migrations on upgrade.
 */
export function getDB(): Promise<IDBDatabase> {
  if (dbInstance) {
    return Promise.resolve(dbInstance);
  }
  if (dbInitPromise) {
    return dbInitPromise;
  }

  dbInitPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      const oldVersion = event.oldVersion;
      const transaction = request.transaction!;

      log.info(`Upgrading database from v${oldVersion} to v${DB_VERSION}`);

      for (let v = oldVersion + 1; v <= DB_VERSION; v++) {
        const migration = MIGRATIONS[v];
        if (migration) {
          log.info(`Running migration v${v}`);
          migration(db, transaction);
        }
      }
    };

    request.onsuccess = () => {
      dbInstance = request.result;
      dbInstance.onclose = () => {
        dbInstance = null;
        dbInitPromise = null;
      };
      dbInstance.onerror = (event) => {
        log.error('Database error', (event.target as IDBRequest).error);
      };
      log.info('Database connection established');
      resolve(dbInstance);
    };

    request.onerror = () => {
      log.error('Failed to open database', request.error);
      dbInitPromise = null;
      reject(request.error);
    };

    request.onblocked = () => {
      log.warn('Database upgrade blocked — close other tabs using the extension');
    };
  });

  return dbInitPromise;
}

/**
 * Close the database connection.
 */
export function closeDB(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    dbInitPromise = null;
  }
}

// ────────────────────────────────────────────────────────────
// Transaction Helpers
// ────────────────────────────────────────────────────────────

/**
 * Run a read-only transaction on one or more stores.
 */
export async function readTransaction<T>(
  storeNames: StoreName | StoreName[],
  callback: (transaction: IDBTransaction) => IDBRequest<T> | Promise<T>
): Promise<T> {
  const db = await getDB();
  const names = Array.isArray(storeNames) ? storeNames : [storeNames];
  const tx = db.transaction(names, 'readonly');

  return new Promise<T>((resolve, reject) => {
    const result = callback(tx);
    if (result instanceof IDBRequest) {
      result.onsuccess = () => resolve(result.result);
      result.onerror = () => reject(result.error);
    } else {
      result.then(resolve).catch(reject);
    }
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Run a read-write transaction on one or more stores.
 */
export async function writeTransaction<T>(
  storeNames: StoreName | StoreName[],
  callback: (transaction: IDBTransaction) => IDBRequest<T> | Promise<T>
): Promise<T> {
  const db = await getDB();
  const names = Array.isArray(storeNames) ? storeNames : [storeNames];
  const tx = db.transaction(names, 'readwrite');

  return new Promise<T>((resolve, reject) => {
    const result = callback(tx);
    if (result instanceof IDBRequest) {
      result.onsuccess = () => resolve(result.result);
      result.onerror = () => reject(result.error);
    } else {
      result.then(resolve).catch(reject);
    }
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Get an object store from a transaction.
 */
export function getStore(tx: IDBTransaction, storeName: StoreName): IDBObjectStore {
  return tx.objectStore(storeName);
}

/**
 * Promisify an IDBRequest.
 */
export function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Batch write with chunking to avoid blocking.
 */
export async function batchWrite<T>(
  storeName: StoreName,
  items: T[],
  chunkSize: number = 50
): Promise<void> {
  const db = await getDB();

  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);

      for (const item of chunk) {
        store.put(item);
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

/**
 * Delete the entire database (for purge all data).
 */
export function deleteDatabase(): Promise<void> {
  closeDB();
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
