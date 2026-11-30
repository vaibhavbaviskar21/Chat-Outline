// ============================================================
// AI Context Bridge — Compression Pipeline
// Orchestrates scoring and extraction
// ============================================================

import type { Conversation, ConversationMessage } from '@/types/conversation';
import type { CompressionResult, CompressedMessageSegment, ArchivedMessageSegment } from '@/types/compression';
import { scoreMessage } from './ImportanceScorer';
import { defaultEstimator } from '../tokenization/TokenEstimator';
import { Logger } from '@/core/logging/Logger';

const log = new Logger('CompressionPipeline');

export async function compressConversation(
  conversation: Conversation
): Promise<CompressionResult> {
  log.info(`Starting compression pipeline for conversation ${conversation.id}`);
  
  const messages = conversation.messages;
  const verbatim: ConversationMessage[] = [];
  const compressed: CompressedMessageSegment[] = [];
  const archived: ArchivedMessageSegment[] = [];
  
  let currentCompressedBatch: ConversationMessage[] = [];
  let currentArchivedBatch: ConversationMessage[] = [];

  const flushCompressed = () => {
    if (currentCompressedBatch.length > 0) {
      const first = currentCompressedBatch[0]!;
      const last = currentCompressedBatch[currentCompressedBatch.length - 1]!;
      compressed.push({
        sequenceRange: [first.sequence, last.sequence],
        summary: `Summary of ${currentCompressedBatch.length} messages.`, // In real implementation, call local or AI summarizer here
        keyFacts: [],
        decisionsFound: [],
        codeReferences: [],
        errorsFound: [],
        todosFound: [],
      });
      currentCompressedBatch = [];
    }
  };

  const flushArchived = () => {
    if (currentArchivedBatch.length > 0) {
      const first = currentArchivedBatch[0]!;
      const last = currentArchivedBatch[currentArchivedBatch.length - 1]!;
      archived.push({
        sequenceRange: [first.sequence, last.sequence],
        topicSummary: `Archived ${currentArchivedBatch.length} messages.`,
        messageCount: currentArchivedBatch.length,
      });
      currentArchivedBatch = [];
    }
  };

  for (const msg of messages) {
    const score = scoreMessage(msg, messages.length);
    
    if (score.classification === 'verbatim') {
      flushCompressed();
      flushArchived();
      verbatim.push(msg);
    } else if (score.classification === 'compressed') {
      flushArchived();
      currentCompressedBatch.push(msg);
    } else {
      flushCompressed();
      currentArchivedBatch.push(msg);
    }
  }

  flushCompressed();
  flushArchived();

  const originalTokens = defaultEstimator.estimateMessages(messages).estimatedTokens;
  const verbatimTokens = defaultEstimator.estimateMessages(verbatim).estimatedTokens;
  const compressedTokens = compressed.length * 100; // rough estimate for summaries
  const archivedTokens = archived.length * 20;

  const totalNewTokens = verbatimTokens + compressedTokens + archivedTokens;

  return {
    verbatimMessages: verbatim,
    compressedSegments: compressed,
    archivedSegments: archived,
    statistics: {
      totalMessages: messages.length,
      verbatimCount: verbatim.length,
      compressedCount: compressed.reduce((acc, seg) => acc + (seg.sequenceRange[1] - seg.sequenceRange[0] + 1), 0),
      archivedCount: archived.reduce((acc, seg) => acc + seg.messageCount, 0),
      originalTokenEstimate: originalTokens,
      compressedTokenEstimate: totalNewTokens,
      compressionRatio: originalTokens > 0 ? (originalTokens - totalNewTokens) / originalTokens : 0,
      importantFactsPreserved: 0,
      codeBlocksPreserved: 0,
      processedAt: new Date().toISOString()
    }
  };
}
