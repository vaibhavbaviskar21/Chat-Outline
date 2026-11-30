// ============================================================
// AI Context Bridge — Normalizer
// Converts RawConversation to Provider-Independent Conversation
// ============================================================

import type { RawConversation, Conversation, ConversationMessage, MessageContent } from '@/types/conversation';
import { hashMessage } from '../conversation/MessageHasher';
import { estimateTokens } from '../tokenization/TokenEstimator';

/**
 * Normalizes a RawConversation extracted from a provider adapter into
 * the standard provider-independent Conversation model.
 */
export async function normalizeConversation(
  raw: RawConversation,
  existingId?: string
): Promise<Conversation> {
  const messages: ConversationMessage[] = [];
  let totalChars = 0;
  let totalWords = 0;
  let totalTokens = 0;
  let codeBlocks = 0;

  for (const rawMsg of raw.messages) {
    const content: MessageContent = {
      text: rawMsg.textContent,
      // In a more advanced implementation, we would map htmlContent to blocks
      // For now, we trust the raw extraction
      blocks: [
        { type: 'text', content: rawMsg.textContent },
        ...rawMsg.codeBlocks.map((c) => ({ type: 'code' as const, content: c.content, language: c.language }))
      ]
    };

    const hash = await hashMessage(rawMsg.role, rawMsg.textContent);
    const tokenEst = estimateTokens(rawMsg.textContent).estimatedTokens;

    totalChars += rawMsg.textContent.length;
    totalWords += rawMsg.textContent.split(/\s+/).length;
    totalTokens += tokenEst;
    codeBlocks += rawMsg.codeBlocks.length;

    messages.push({
      id: crypto.randomUUID(),
      role: rawMsg.role,
      content,
      sequence: rawMsg.sequence,
      contentHash: hash,
      captureStatus: 'captured',
      metadata: {
        model: rawMsg.model,
        tokenEstimate: tokenEst,
      }
    });
  }

  const now = new Date().toISOString();

  return {
    id: existingId ?? crypto.randomUUID(),
    provider: raw.provider,
    title: raw.title,
    sourceUrl: raw.sourceUrl,
    createdAt: now,
    updatedAt: now,
    messages,
    attachments: [],
    metadata: {
      model: raw.model,
      messageCount: messages.length,
      codeBlockCount: codeBlocks,
      estimatedTokens: totalTokens,
      characterCount: totalChars,
      wordCount: totalWords,
      codePercentage: totalChars > 0 ? (messages.reduce((acc, m) => acc + m.content.blocks.filter(b => b.type === 'code').reduce((c, b) => c + b.content.length, 0), 0) / totalChars) * 100 : 0
    },
    extractionInfo: {
      extractedAt: raw.extractedAt,
      extractionMethod: 'adapter',
      adapterVersion: '1.0.0',
      warnings: raw.warnings,
      partialCapture: false,
      scrollAssisted: raw.scrollAssisted,
      totalMessagesDetected: messages.length,
      totalMessagesCaptured: messages.length
    }
  };
}
