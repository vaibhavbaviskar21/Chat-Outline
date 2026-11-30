// ============================================================
// AI Context Bridge — AICB Serializer
// Creates the portable .aicb package
// ============================================================

import type { Conversation } from '@/types/conversation';
import type { AICBPackage, HandoffRecord } from '@/types/handoff';
import { compressConversation } from '../compression/CompressionPipeline';
import { LayeredCompressor } from '../compression/LayeredCompressor';


export async function createHandoffPackage(
  conversation: Conversation
): Promise<HandoffRecord> {
  
  const compressor = new LayeredCompressor();
  const requirements = compressor.extractRequirements(conversation.messages);
  const decisions = compressor.extractDecisions(conversation.messages);
  const todos = compressor.extractTodos(conversation.messages);
  const errors = compressor.extractErrors(conversation.messages);
  const code = compressor.extractImportantCode(conversation.messages);

  const compressionResult = await compressConversation(conversation);

  const pkg: AICBPackage = {
    format: 'AICB',
    version: '1.0',
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    integrity: { sha256: '', contentLength: 0 }, // computed later
    source: {
      provider: conversation.provider,
      conversationUrl: conversation.sourceUrl,
      title: conversation.title,
      conversationId: conversation.id
    },
    project: {
      name: conversation.metadata.project ?? 'Unknown Project',
      goal: 'Continue conversation'
    },
    persistentContext: [],
    requirements,
    decisions,
    architecture: [],
    importantFacts: [],
    openProblems: [],
    todos,
    importantCode: code,
    errors,
    recentMessages: compressionResult.verbatimMessages,
    compressedHistory: compressionResult.compressedSegments.map(s => ({
      sequenceRange: s.sequenceRange,
      summary: s.summary,
      topicsCovered: s.keyFacts, // mapping keyFacts to topicsCovered
      decisionsInSegment: s.decisionsFound,
      codeReferenced: s.codeReferences.length > 0
    })),
    attachments: conversation.attachments,
    fidelityReport: {
      totalMessages: conversation.messages.length,
      preservedVerbatim: compressionResult.verbatimMessages.length,
      compressedMessages: compressionResult.compressedSegments.length,
      archivedMessages: compressionResult.archivedSegments.length,
      importantFactsDetected: requirements.length + decisions.length,
      importantFactsPreserved: requirements.length + decisions.length,
      codeBlocksDetected: code.length,
      codeBlocksPreserved: code.length,
      openTasksDetected: todos.length,
      openTasksPreserved: todos.length,
      estimatedTokens: compressionResult.statistics.compressedTokenEstimate,
      compressionRatio: compressionResult.statistics.compressionRatio,
      generatedAt: new Date().toISOString()
    }
  };

  const packageJson = JSON.stringify(pkg);
  
  // Hash for integrity
  const encoder = new TextEncoder();
  const dataBuffer = encoder.encode(packageJson);
  const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const sha256 = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');

  pkg.integrity = { sha256, contentLength: packageJson.length };
  
  // Re-serialize with hash
  const finalPackageData = JSON.stringify(pkg);

  return {
    id: crypto.randomUUID(),
    conversationId: conversation.id,
    provider: conversation.provider,
    title: conversation.title ?? 'Untitled',
    createdAt: pkg.createdAt,
    packageSize: finalPackageData.length,
    messageCount: conversation.messages.length,
    estimatedTokens: pkg.fidelityReport.estimatedTokens,
    compressionRatio: pkg.fidelityReport.compressionRatio,
    fidelityReport: pkg.fidelityReport,
    packageData: finalPackageData
  };
}
