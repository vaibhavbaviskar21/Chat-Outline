// ============================================================
// AI Context Bridge — Importance Scorer
// Scores messages to determine compression strategy
// ============================================================

import type { MessageImportanceScore, ImportanceWeights, ClassificationThresholds } from '@/types/compression';
import type { ConversationMessage } from '@/types/conversation';

const DEFAULT_WEIGHTS: ImportanceWeights = {
  recency: 30,
  containsCode: 20,
  containsDecision: 15,
  containsRequirement: 15,
  containsError: 15,
  containsTodo: 10,
  containsConfig: 10,
  containsReference: 10,
  isUserMessage: 5,
  containsNumbers: 5,
  containsSchema: 10,
  isPinned: 100,
};

const DEFAULT_THRESHOLDS: ClassificationThresholds = {
  verbatimMinScore: 60,
  compressedMinScore: 25,
  recentMessageCount: 10,
};

export function scoreMessage(
  message: ConversationMessage,
  totalMessages: number,
  weights: ImportanceWeights = DEFAULT_WEIGHTS,
  thresholds: ClassificationThresholds = DEFAULT_THRESHOLDS
): MessageImportanceScore {
  const breakdown: Partial<ImportanceWeights> = {};
  let score = 0;

  // 1. Recency
  const recencyFactor = Math.max(0, 1 - (totalMessages - message.sequence) / (totalMessages || 1));
  breakdown.recency = recencyFactor * weights.recency;
  score += breakdown.recency;

  // 2. User message
  if (message.role === 'user') {
    breakdown.isUserMessage = weights.isUserMessage;
    score += breakdown.isUserMessage;
  }

  // 3. User metadata (pinned)
  if (message.metadata.isPinned) {
    breakdown.isPinned = weights.isPinned;
    score += breakdown.isPinned;
  }

  // Content analysis
  const text = message.content.text.toLowerCase();
  
  if (message.content.blocks.some(b => b.type === 'code')) {
    breakdown.containsCode = weights.containsCode;
    score += breakdown.containsCode;
  }

  if (/(decided|chose|will use|decision:|architecture:|tech stack:)/i.test(text)) {
    breakdown.containsDecision = weights.containsDecision;
    score += breakdown.containsDecision;
  }

  if (/(must|should|required|requirement:|needs to)/i.test(text)) {
    breakdown.containsRequirement = weights.containsRequirement;
    score += breakdown.containsRequirement;
  }

  if (/(error|exception|stack trace|failed|bug:|fix:)/i.test(text)) {
    breakdown.containsError = weights.containsError;
    score += breakdown.containsError;
  }

  if (/(todo|fixme|next:|pending:|implement:)/i.test(text)) {
    breakdown.containsTodo = weights.containsTodo;
    score += breakdown.containsTodo;
  }

  // Normalize
  score = Math.min(100, score);

  // Classify
  let classification: MessageImportanceScore['classification'] = 'archived';
  const isRecent = totalMessages - message.sequence <= thresholds.recentMessageCount;
  
  if (isRecent || score >= thresholds.verbatimMinScore || message.metadata.isPinned) {
    classification = 'verbatim';
  } else if (score >= thresholds.compressedMinScore) {
    classification = 'compressed';
  }

  return {
    messageId: message.id,
    sequence: message.sequence,
    totalScore: score,
    breakdown,
    classification
  };
}
