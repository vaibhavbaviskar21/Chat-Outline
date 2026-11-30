// ============================================================
// AI Context Bridge — Conversation Repository
// CRUD operations for conversations and messages in IndexedDB
// ============================================================

import { getDB, promisify, batchWrite } from './indexeddb';
import { STORES } from './schema';
import type { Conversation, ConversationMessage } from '@/types/conversation';
import { Logger } from '@/core/logging/Logger';

const log = new Logger('ConversationRepo');

// ────────────────────────────────────────────────────────────
// Stored record shapes (messages stored separately for perf)
// ────────────────────────────────────────────────────────────

interface StoredConversation extends Omit<Conversation, 'messages'> {
  // Messages are stored in a separate object store for efficiency
}

interface StoredMessage extends ConversationMessage {
  conversationId: string;
}

// ────────────────────────────────────────────────────────────
// Conversation CRUD
// ────────────────────────────────────────────────────────────

export async function saveConversation(conversation: Conversation): Promise<void> {
  const db = await getDB();

  // Separate messages from conversation record
  const { messages, ...conversationData } = conversation;

  const tx = db.transaction([STORES.CONVERSATIONS, STORES.MESSAGES], 'readwrite');
  const convStore = tx.objectStore(STORES.CONVERSATIONS);
  const msgStore = tx.objectStore(STORES.MESSAGES);

  // Save conversation metadata
  convStore.put(conversationData);

  // Save messages with conversationId reference
  for (const msg of messages) {
    const storedMsg: StoredMessage = { ...msg, conversationId: conversation.id };
    msgStore.put(storedMsg);
  }

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  log.debug(`Saved conversation ${conversation.id} with ${messages.length} messages`);
}

export async function getConversation(id: string): Promise<Conversation | null> {
  const db = await getDB();
  const tx = db.transaction([STORES.CONVERSATIONS, STORES.MESSAGES], 'readonly');

  const convStore = tx.objectStore(STORES.CONVERSATIONS);
  const convData = await promisify<StoredConversation | undefined>(convStore.get(id));

  if (!convData) return null;

  const msgStore = tx.objectStore(STORES.MESSAGES);
  const msgIndex = msgStore.index('conversationId');
  const messages = await promisify<StoredMessage[]>(msgIndex.getAll(id));

  // Sort messages by sequence
  messages.sort((a, b) => a.sequence - b.sequence);

  // Remove conversationId from messages before returning
  const cleanMessages: ConversationMessage[] = messages.map(
    ({ conversationId: _cid, ...msg }) => msg
  );

  return { ...convData, messages: cleanMessages };
}

export async function getAllConversations(): Promise<Array<Omit<Conversation, 'messages'> & { messageCount: number }>> {
  const db = await getDB();
  const tx = db.transaction([STORES.CONVERSATIONS], 'readonly');
  const store = tx.objectStore(STORES.CONVERSATIONS);

  const conversations = await promisify<StoredConversation[]>(store.getAll());

  return conversations
    .map((conv) => ({
      ...conv,
      messages: [],
      messageCount: conv.metadata.messageCount,
    }))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export async function deleteConversation(id: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction([STORES.CONVERSATIONS, STORES.MESSAGES, STORES.ATTACHMENTS], 'readwrite');

  const convStore = tx.objectStore(STORES.CONVERSATIONS);
  convStore.delete(id);

  // Delete associated messages
  const msgStore = tx.objectStore(STORES.MESSAGES);
  const msgIndex = msgStore.index('conversationId');
  const msgKeys = await promisify<IDBValidKey[]>(msgIndex.getAllKeys(id));
  for (const key of msgKeys) {
    msgStore.delete(key);
  }

  // Delete associated attachments
  const attStore = tx.objectStore(STORES.ATTACHMENTS);
  const attIndex = attStore.index('conversationId');
  const attKeys = await promisify<IDBValidKey[]>(attIndex.getAllKeys(id));
  for (const key of attKeys) {
    attStore.delete(key);
  }

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  log.info(`Deleted conversation ${id}`);
}

// ────────────────────────────────────────────────────────────
// Message Operations
// ────────────────────────────────────────────────────────────

export async function getMessages(conversationId: string): Promise<ConversationMessage[]> {
  const db = await getDB();
  const tx = db.transaction(STORES.MESSAGES, 'readonly');
  const store = tx.objectStore(STORES.MESSAGES);
  const index = store.index('conversationId');

  const messages = await promisify<StoredMessage[]>(index.getAll(conversationId));
  messages.sort((a, b) => a.sequence - b.sequence);

  return messages.map(({ conversationId: _cid, ...msg }) => msg);
}

export async function addMessages(
  conversationId: string,
  messages: ConversationMessage[]
): Promise<void> {
  const storedMessages: StoredMessage[] = messages.map((msg) => ({
    ...msg,
    conversationId,
  }));

  await batchWrite(STORES.MESSAGES, storedMessages);
  log.debug(`Added ${messages.length} messages to conversation ${conversationId}`);
}

export async function messageExistsByHash(contentHash: string): Promise<boolean> {
  const db = await getDB();
  const tx = db.transaction(STORES.MESSAGES, 'readonly');
  const store = tx.objectStore(STORES.MESSAGES);
  const index = store.index('contentHash');

  const key = await promisify(index.getKey(contentHash));
  return key !== undefined;
}

export async function updateMessageMetadata(
  messageId: string,
  updates: Partial<ConversationMessage['metadata']>
): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(STORES.MESSAGES, 'readwrite');
  const store = tx.objectStore(STORES.MESSAGES);

  const msg = await promisify<StoredMessage | undefined>(store.get(messageId));
  if (!msg) return;

  msg.metadata = { ...msg.metadata, ...updates };
  store.put(msg);

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ────────────────────────────────────────────────────────────
// Search
// ────────────────────────────────────────────────────────────

export async function searchConversations(query: string): Promise<Conversation[]> {
  const allConversations = await getAllConversations();
  const lowerQuery = query.toLowerCase();

  // Filter by title match
  const matches = allConversations.filter((conv) =>
    conv.title?.toLowerCase().includes(lowerQuery) ||
    conv.provider.toLowerCase().includes(lowerQuery) ||
    conv.metadata.project?.toLowerCase().includes(lowerQuery)
  );

  // Load full conversations for matched items
  const results: Conversation[] = [];
  for (const match of matches.slice(0, 20)) {
    const full = await getConversation(match.id);
    if (full) results.push(full);
  }

  return results;
}

export async function searchMessages(
  query: string,
  conversationId?: string
): Promise<Array<ConversationMessage & { conversationId: string }>> {
  const db = await getDB();
  const tx = db.transaction(STORES.MESSAGES, 'readonly');
  const store = tx.objectStore(STORES.MESSAGES);

  let allMessages: StoredMessage[];

  if (conversationId) {
    const index = store.index('conversationId');
    allMessages = await promisify<StoredMessage[]>(index.getAll(conversationId));
  } else {
    allMessages = await promisify<StoredMessage[]>(store.getAll());
  }

  const lowerQuery = query.toLowerCase();

  return allMessages
    .filter((msg) =>
      msg.content.text.toLowerCase().includes(lowerQuery) ||
      msg.content.blocks.some((b) => b.content.toLowerCase().includes(lowerQuery))
    )
    .slice(0, 50);
}
