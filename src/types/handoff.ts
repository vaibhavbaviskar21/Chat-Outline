// ============================================================
// AI Context Bridge — AICB Handoff Package Types
// Portable context bundle schema (version 1.0)
// ============================================================

import type { ConversationMessage, Attachment, ProviderId } from './conversation';

/** Current AICB schema version */
export const AICB_SCHEMA_VERSION = 1;
export const AICB_FORMAT = 'AICB' as const;
export const AICB_VERSION = '1.0' as const;

// ────────────────────────────────────────────────────────────
// Context Layer Items
// ────────────────────────────────────────────────────────────

export interface ContextItem {
  id: string;
  category: string;
  content: string;
  importance: 'critical' | 'high' | 'medium' | 'low';
  source: 'extracted' | 'user' | 'ai_summary';
  messageSequences?: number[];
}

export interface Requirement {
  id: string;
  type: 'functional' | 'non_functional';
  description: string;
  status: 'active' | 'completed' | 'deferred' | 'cancelled';
  source: 'extracted' | 'user';
}

export interface Decision {
  id: string;
  description: string;
  rationale?: string;
  alternatives?: string[];
  status: 'final' | 'tentative' | 'superseded';
  messageSequence?: number;
}

export interface ArchitectureItem {
  id: string;
  category: 'service' | 'api' | 'database' | 'queue' | 'auth' | 'data_flow' | 'infrastructure' | 'other';
  name: string;
  description: string;
  details?: string;
}

export interface Problem {
  id: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved' | 'wont_fix';
  relatedError?: string;
  attemptedFixes?: string[];
}

export interface Todo {
  id: string;
  description: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  status: 'pending' | 'in_progress' | 'completed';
  messageSequence?: number;
}

export interface CodeSnippet {
  id: string;
  language?: string;
  filename?: string;
  content: string;
  purpose?: string;
  messageSequence?: number;
  isLatest: boolean;
}

export interface ErrorRecord {
  id: string;
  error: string;
  cause?: string;
  attemptedFix?: string;
  result?: string;
  currentState: 'unresolved' | 'resolved' | 'partially_resolved' | 'worked_around';
  messageSequence?: number;
}

export interface CompressedSegment {
  sequenceRange: [number, number];
  summary: string;
  topicsCovered: string[];
  decisionsInSegment: string[];
  codeReferenced: boolean;
}

// ────────────────────────────────────────────────────────────
// Fidelity Report
// ────────────────────────────────────────────────────────────

export interface FidelityReport {
  totalMessages: number;
  preservedVerbatim: number;
  compressedMessages: number;
  archivedMessages: number;
  importantFactsDetected: number;
  importantFactsPreserved: number;
  codeBlocksDetected: number;
  codeBlocksPreserved: number;
  openTasksDetected: number;
  openTasksPreserved: number;
  estimatedTokens: number;
  compressionRatio: number;
  generatedAt: string;
}

// ────────────────────────────────────────────────────────────
// AICB Package (top-level)
// ────────────────────────────────────────────────────────────

export interface AICBSource {
  provider: ProviderId;
  conversationUrl?: string;
  title?: string;
  conversationId?: string;
}

export interface AICBProject {
  name: string;
  goal: string;
  techStack?: string[];
}

export interface AICBIntegrity {
  sha256: string;
  contentLength: number;
}

export interface AICBPackage {
  format: typeof AICB_FORMAT;
  version: typeof AICB_VERSION;
  schemaVersion: number;
  createdAt: string;
  integrity: AICBIntegrity;
  source: AICBSource;
  project: AICBProject;
  persistentContext: ContextItem[];
  requirements: Requirement[];
  decisions: Decision[];
  architecture: ArchitectureItem[];
  importantFacts: string[];
  openProblems: Problem[];
  todos: Todo[];
  importantCode: CodeSnippet[];
  errors: ErrorRecord[];
  recentMessages: ConversationMessage[];
  compressedHistory: CompressedSegment[];
  attachments: Attachment[];
  sourceMessages?: ConversationMessage[];
  fidelityReport: FidelityReport;
}

// ────────────────────────────────────────────────────────────
// Handoff Record (stored in IndexedDB)
// ────────────────────────────────────────────────────────────

export interface HandoffRecord {
  id: string;
  conversationId: string;
  provider: ProviderId;
  title: string;
  createdAt: string;
  packageSize: number;
  messageCount: number;
  estimatedTokens: number;
  compressionRatio: number;
  fidelityReport: FidelityReport;
  /** The serialized AICB package JSON */
  packageData: string;
}

// ────────────────────────────────────────────────────────────
// Import Validation
// ────────────────────────────────────────────────────────────

export interface ImportValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  package?: AICBPackage;
  preview?: {
    title?: string;
    provider?: string;
    messageCount: number;
    importantFactCount: number;
    taskCount: number;
    codeBlockCount: number;
    estimatedTokens: number;
  };
}
