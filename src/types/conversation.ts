// ============================================================
// AI Context Bridge — Core Conversation Types
// Provider-independent normalized conversation model
// ============================================================

/** Supported AI provider identifiers */
export type ProviderId = 'claude' | 'chatgpt' | (string & {});

/** Message role in the conversation */
export type MessageRole =
  | 'system'
  | 'developer'
  | 'user'
  | 'assistant'
  | 'tool'
  | 'unknown';

/** How completely the message was captured */
export type CaptureStatus =
  | 'captured'
  | 'partial'
  | 'metadata_only'
  | 'unavailable';

/** Content block type in a message */
export type ContentBlockType =
  | 'text'
  | 'code'
  | 'table'
  | 'image'
  | 'file'
  | 'quote'
  | 'heading'
  | 'list'
  | 'math';

// ────────────────────────────────────────────────────────────
// Content Blocks
// ────────────────────────────────────────────────────────────

export interface ContentBlock {
  type: ContentBlockType;
  content: string;
  language?: string;        // For code blocks
  level?: number;           // For headings (1-6)
  ordered?: boolean;        // For lists
  alt?: string;             // For images
  caption?: string;         // For tables / images
}

export interface MessageContent {
  /** Plain text representation (fallback) */
  text: string;
  /** Structured content blocks preserving formatting */
  blocks: ContentBlock[];
}

// ────────────────────────────────────────────────────────────
// Messages
// ────────────────────────────────────────────────────────────

export interface MessageMetadata {
  model?: string;
  tokenEstimate?: number;
  isPinned?: boolean;
  isExcluded?: boolean;
  importance?: number;          // 0-100 score
  userNote?: string;
  isEdited?: boolean;
  isRegenerated?: boolean;
  editHistory?: string[];       // Previous content hashes
}

export interface ConversationMessage {
  id: string;
  role: MessageRole;
  content: MessageContent;
  timestamp?: string;           // ISO 8601
  sequence: number;             // 0-based order in conversation
  contentHash: string;          // SHA-256(role + text) for dedup
  captureStatus: CaptureStatus;
  metadata: MessageMetadata;
}

// ────────────────────────────────────────────────────────────
// Attachments
// ────────────────────────────────────────────────────────────

export interface Attachment {
  id: string;
  conversationId: string;
  filename: string;
  mimeType?: string;
  sizeBytes?: number;
  contentHash?: string;
  captureStatus: CaptureStatus;
  metadata?: Record<string, string>;
}

// ────────────────────────────────────────────────────────────
// Conversation Metadata
// ────────────────────────────────────────────────────────────

export interface ConversationMetadata {
  model?: string;
  project?: string;
  tags?: string[];
  messageCount: number;
  codeBlockCount: number;
  estimatedTokens: number;
  characterCount: number;
  wordCount: number;
  codePercentage: number;
}

export interface ExtractionInfo {
  extractedAt: string;          // ISO 8601
  extractionMethod: string;     // e.g. 'dom-v1', 'accessibility', 'heuristic'
  adapterVersion: string;
  warnings: ExtractionWarning[];
  partialCapture: boolean;
  scrollAssisted: boolean;
  totalMessagesDetected: number;
  totalMessagesCaptured: number;
}

export interface ExtractionWarning {
  code: string;
  message: string;
  messageSequences?: number[];  // Which messages were affected
}

// ────────────────────────────────────────────────────────────
// Conversation (Top-Level)
// ────────────────────────────────────────────────────────────

export interface Conversation {
  id: string;
  provider: ProviderId;
  title?: string;
  sourceUrl?: string;
  createdAt: string;
  updatedAt: string;
  messages: ConversationMessage[];
  attachments: Attachment[];
  metadata: ConversationMetadata;
  extractionInfo: ExtractionInfo;
}

// ────────────────────────────────────────────────────────────
// Raw Extraction Output (pre-normalization)
// ────────────────────────────────────────────────────────────

export interface RawMessage {
  role: MessageRole;
  htmlContent: string;
  textContent: string;
  codeBlocks: Array<{
    language?: string;
    content: string;
  }>;
  sequence: number;
  timestamp?: string;
  model?: string;
}

export interface RawConversation {
  provider: ProviderId;
  title?: string;
  sourceUrl: string;
  messages: RawMessage[];
  model?: string;
  extractedAt: string;
  warnings: ExtractionWarning[];
  scrollAssisted: boolean;
}

// ────────────────────────────────────────────────────────────
// Conversation Change Events
// ────────────────────────────────────────────────────────────

export type ConversationChangeType =
  | 'new_message'
  | 'message_edited'
  | 'message_regenerated'
  | 'message_deleted'
  | 'conversation_loaded'
  | 'navigation';

export interface ConversationChange {
  type: ConversationChangeType;
  timestamp: string;
  messageSequence?: number;
  newContent?: string;
  previousHash?: string;
}

export interface ConversationDetection {
  detected: boolean;
  provider: ProviderId;
  conversationId?: string;
  title?: string;
  messageCount?: number;
  url: string;
}
