// ============================================================
// AI Context Bridge — Layered Compressor
// Extracts structured information into the 10-layer hierarchy
// ============================================================

import type { ConversationMessage } from '@/types/conversation';
import type { 
  Requirement, Decision, Todo, 
  CodeSnippet, ErrorRecord 
} from '@/types/handoff';

/**
 * Heuristically extracts structured context from a set of messages.
 * This is the local, non-AI fallback.
 */
export class LayeredCompressor {
  extractRequirements(messages: ConversationMessage[]): Requirement[] {
    const results: Requirement[] = [];
    const pattern = /(?:must|should|required|requirement:|needs to)\s+([^.\n]+)/gi;
    
    for (const msg of messages) {
      if (msg.role !== 'user' && msg.role !== 'assistant') continue;
      const text = msg.content.text;
      
      let match;
      while ((match = pattern.exec(text)) !== null) {
        if (match[1] && match[1].length > 10) {
          results.push({
            id: crypto.randomUUID(),
            type: 'functional',
            description: match[1].trim(),
            status: 'active',
            source: 'extracted'
          });
        }
      }
    }
    return results;
  }

  extractDecisions(messages: ConversationMessage[]): Decision[] {
    const results: Decision[] = [];
    const pattern = /(?:decided|chose|will use|decision:|we will)\s+([^.\n]+)/gi;
    
    for (const msg of messages) {
      const text = msg.content.text;
      
      let match;
      while ((match = pattern.exec(text)) !== null) {
        if (match[1] && match[1].length > 10) {
          results.push({
            id: crypto.randomUUID(),
            description: match[1].trim(),
            status: 'final',
            messageSequence: msg.sequence
          });
        }
      }
    }
    return results;
  }

  extractTodos(messages: ConversationMessage[]): Todo[] {
    const results: Todo[] = [];
    const pattern = /(?:todo|fixme|next:|pending:|implement:)\s*([^.\n]+)/gi;
    
    for (const msg of messages) {
      const text = msg.content.text;
      
      let match;
      while ((match = pattern.exec(text)) !== null) {
        if (match[1] && match[1].length > 5) {
          results.push({
            id: crypto.randomUUID(),
            description: match[1].trim(),
            priority: 'medium',
            status: 'pending',
            messageSequence: msg.sequence
          });
        }
      }
    }
    return results;
  }

  extractErrors(messages: ConversationMessage[]): ErrorRecord[] {
    const results: ErrorRecord[] = [];
    const pattern = /(?:error|exception|failed|traceback):\s*([^.\n]+)/gi;
    
    for (const msg of messages) {
      const text = msg.content.text;
      
      let match;
      while ((match = pattern.exec(text)) !== null) {
        if (match[1] && match[1].length > 10) {
          results.push({
            id: crypto.randomUUID(),
            error: match[1].trim(),
            currentState: 'unresolved', // Assume unresolved unless told otherwise
            messageSequence: msg.sequence
          });
        }
      }
    }
    return results;
  }

  extractImportantCode(messages: ConversationMessage[]): CodeSnippet[] {

    
    // We want the *latest* version of code blocks. 
    // We'll track by filename/language heuristic to only keep the latest.
    const fileVersions = new Map<string, CodeSnippet>();

    for (const msg of messages) {
      for (const block of msg.content.blocks) {
        if (block.type === 'code' && block.content.length > 50) { // skip tiny snippets
          // Try to guess a filename from the text preceding the block, or use language
          const filenameMatch = msg.content.text.match(new RegExp(`([a-zA-Z0-9_-]+\\.${block.language || '[a-z]+'})`));
          const key = filenameMatch ? filenameMatch[1] : (block.language || 'unknown');
          
          if (key) {
            fileVersions.set(key, {
              id: crypto.randomUUID(),
              language: block.language,
              filename: filenameMatch ? filenameMatch[1] : undefined,
              content: block.content,
              messageSequence: msg.sequence,
              isLatest: true
            });
          }
        }
      }
    }

    return Array.from(fileVersions.values());
  }
}
