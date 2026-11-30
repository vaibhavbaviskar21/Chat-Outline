// ============================================================
// AI Context Bridge — Chrome Extension Message Types
// Type-safe message passing between extension contexts
// ============================================================

import type { ProviderId, ConversationDetection, Conversation } from './conversation';
import type { HandoffRecord, AICBPackage, ImportValidationResult } from './handoff';

// ────────────────────────────────────────────────────────────
// Message Action Types
// ────────────────────────────────────────────────────────────

export type MessageAction =
  // Provider detection
  | 'DETECT_PROVIDER'
  | 'PROVIDER_DETECTED'
  // Extraction
  | 'EXTRACT_CONVERSATION'
  | 'EXTRACTION_COMPLETE'
  | 'EXTRACTION_ERROR'
  | 'CAPTURE_FULL_CONVERSATION'
  // Observation
  | 'START_OBSERVING'
  | 'STOP_OBSERVING'
  | 'CONVERSATION_CHANGED'
  // Handoff
  | 'CREATE_HANDOFF'
  | 'HANDOFF_CREATED'
  | 'HANDOFF_ERROR'
  // Import/Export
  | 'EXPORT_AICB'
  | 'EXPORT_MARKDOWN'
  | 'IMPORT_AICB'
  | 'IMPORT_VALIDATED'
  // Injection
  | 'INJECT_PROMPT'
  | 'INJECTION_COMPLETE'
  | 'INJECTION_ERROR'
  // Storage
  | 'GET_CONVERSATIONS'
  | 'GET_CONVERSATION'
  | 'DELETE_CONVERSATION'
  | 'GET_HANDOFFS'
  | 'GET_HANDOFF'
  | 'DELETE_HANDOFF'
  // Settings
  | 'GET_SETTINGS'
  | 'UPDATE_SETTINGS'
  // Status
  | 'GET_STATUS'
  | 'STATUS_UPDATE'
  // Side panel
  | 'OPEN_SIDE_PANEL'
  // Health
  | 'PING'
  | 'PONG';

// ────────────────────────────────────────────────────────────
// Message Payloads
// ────────────────────────────────────────────────────────────

export interface DetectProviderResponse {
  detection: ConversationDetection;
}

export interface ExtractConversationRequest {
  scrollAssisted?: boolean;
  maxScrollAttempts?: number;
}

export interface ExtractConversationResponse {
  conversation: Conversation;
}

export interface CreateHandoffRequest {
  conversationId: string;
  options?: {
    recentMessageCount?: number;
    maxTokens?: number;
    compressionLevel?: 'light' | 'moderate' | 'aggressive';
    includeSourceMessages?: boolean;
  };
}

export interface CreateHandoffResponse {
  handoff: HandoffRecord;
}

export interface ImportAICBRequest {
  packageData: string;
}

export interface ImportAICBResponse {
  validation: ImportValidationResult;
  package?: AICBPackage;
}

export interface InjectPromptRequest {
  prompt: string;
  clearFirst?: boolean;
  autoSend?: boolean;
}

export interface GetConversationsResponse {
  conversations: Array<{
    id: string;
    provider: ProviderId;
    title?: string;
    updatedAt: string;
    messageCount: number;
    estimatedTokens: number;
  }>;
}

export interface StatusUpdate {
  provider: ProviderId | null;
  conversationDetected: boolean;
  title?: string;
  messageCount: number;
  estimatedTokens: number;
  contextHealth: ContextHealthStatus;
  isObserving: boolean;
  lastCaptureAt?: string;
}

export type ContextHealthStatus =
  | 'safe'
  | 'large'
  | 'very_large'
  | 'handoff_recommended';

// ────────────────────────────────────────────────────────────
// Generic Message Envelope
// ────────────────────────────────────────────────────────────

export interface ExtensionMessage<T = unknown> {
  action: MessageAction;
  payload?: T;
  requestId?: string;
  error?: string;
  timestamp: number;
}

// ────────────────────────────────────────────────────────────
// Type-safe message sender/receiver
// ────────────────────────────────────────────────────────────

export function createMessage<T>(
  action: MessageAction,
  payload?: T,
  requestId?: string
): ExtensionMessage<T> {
  return {
    action,
    payload,
    requestId: requestId ?? crypto.randomUUID(),
    timestamp: Date.now(),
  };
}
