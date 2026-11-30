// ============================================================
// AI Context Bridge — Compression & Scoring Types
// Message importance scoring and hierarchical compression
// ============================================================

import type { ConversationMessage } from './conversation';

// ────────────────────────────────────────────────────────────
// Message Importance Scoring
// ────────────────────────────────────────────────────────────

export interface ImportanceWeights {
  recency: number;          // 0-30: higher for recent messages
  containsCode: number;     // 0-20: code blocks are often important
  containsDecision: number; // 0-15: "decided", "chose", "will use"
  containsRequirement: number; // 0-15: "must", "should", "required"
  containsError: number;    // 0-15: error messages, stack traces
  containsTodo: number;     // 0-10: TODO, FIXME, next steps
  containsConfig: number;   // 0-10: file names, URLs, config values
  containsReference: number; // 0-10: references by later messages
  isUserMessage: number;    // 0-5: user messages as context
  containsNumbers: number;  // 0-5: specific numbers, values
  containsSchema: number;   // 0-10: database schema, API specs
  isPinned: number;         // 0-100: user pinned = always preserve
}

export interface MessageImportanceScore {
  messageId: string;
  sequence: number;
  totalScore: number;       // 0-100 normalized
  breakdown: Partial<ImportanceWeights>;
  classification: MessageClassification;
}

// ────────────────────────────────────────────────────────────
// Message Classification
// ────────────────────────────────────────────────────────────

export type MessageClassification =
  | 'verbatim'     // Keep as-is (recent + high importance)
  | 'compressed'   // Summarize but preserve key details
  | 'archived';    // Aggressive summarization

export interface ClassificationThresholds {
  verbatimMinScore: number;    // Default 60
  compressedMinScore: number;  // Default 25
  recentMessageCount: number;  // Default 10 — always verbatim
}

// ────────────────────────────────────────────────────────────
// Compression Result
// ────────────────────────────────────────────────────────────

export interface CompressionResult {
  verbatimMessages: ConversationMessage[];
  compressedSegments: CompressedMessageSegment[];
  archivedSegments: ArchivedMessageSegment[];
  statistics: CompressionStatistics;
}

export interface CompressedMessageSegment {
  sequenceRange: [number, number];
  summary: string;
  keyFacts: string[];
  decisionsFound: string[];
  codeReferences: Array<{
    language?: string;
    filename?: string;
    purpose: string;
    contentPreview: string;  // First 200 chars
  }>;
  errorsFound: string[];
  todosFound: string[];
}

export interface ArchivedMessageSegment {
  sequenceRange: [number, number];
  topicSummary: string;
  messageCount: number;
}

export interface CompressionStatistics {
  totalMessages: number;
  verbatimCount: number;
  compressedCount: number;
  archivedCount: number;
  originalTokenEstimate: number;
  compressedTokenEstimate: number;
  compressionRatio: number;
  importantFactsPreserved: number;
  codeBlocksPreserved: number;
  processedAt: string;
}

// ────────────────────────────────────────────────────────────
// Context Health
// ────────────────────────────────────────────────────────────

export interface ContextHealthConfig {
  safeThreshold: number;           // Default 30000 tokens
  largeThreshold: number;          // Default 60000 tokens
  veryLargeThreshold: number;      // Default 90000 tokens
  handoffThreshold: number;        // Default 100000 tokens
  modelLimits: Record<string, number>;  // Model-specific overrides
}

// ────────────────────────────────────────────────────────────
// Token Estimation
// ────────────────────────────────────────────────────────────

export interface TokenEstimate {
  characters: number;
  words: number;
  estimatedTokens: number;
  codePercentage: number;
  method: 'chars_div_4' | 'word_based' | 'tokenizer';
  model?: string;
  isExact: boolean;
}

export interface TokenEstimatorInterface {
  estimate(text: string, model?: string): TokenEstimate;
  estimateMessages(messages: ConversationMessage[], model?: string): TokenEstimate;
}
