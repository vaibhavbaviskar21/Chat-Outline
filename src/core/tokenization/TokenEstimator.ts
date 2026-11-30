// ============================================================
// AI Context Bridge — Token Estimator
// Fast local token estimation (character-based approximation)
// ============================================================

import type { TokenEstimate, TokenEstimatorInterface } from '@/types/compression';
import type { ConversationMessage } from '@/types/conversation';

// Rough heuristic: ~4 characters per token for English text
const CHARS_PER_TOKEN = 4;

export class TokenEstimator implements TokenEstimatorInterface {
  estimate(text: string, model?: string): TokenEstimate {
    return estimateTokens(text, model);
  }

  estimateMessages(messages: ConversationMessage[], model?: string): TokenEstimate {
    let text = '';
    for (const m of messages) {
      text += `<|im_start|>${m.role}\n${m.content.text}\n<|im_end|>\n`;
    }
    return estimateTokens(text, model);
  }
}

export function estimateTokens(text: string, model?: string): TokenEstimate {
  const chars = text.length;
  const words = text.split(/\s+/).filter(w => w.length > 0).length;
  const estimatedTokens = Math.ceil(chars / CHARS_PER_TOKEN);
  
  // Rough code percentage (simple heuristic checking for common programming constructs or high symbol density)
  const codeKeywords = ['function', 'class', 'const', 'let', 'var', 'def', 'import', 'return', 'if', 'else', 'for', 'while', '=>', '{', '}', ';'];
  let codeLikeMatches = 0;
  for (const keyword of codeKeywords) {
      if (text.includes(keyword)) codeLikeMatches++;
  }
  
  const codePercentage = Math.min(100, Math.round((codeLikeMatches / codeKeywords.length) * 100));

  return {
    characters: chars,
    words,
    estimatedTokens,
    codePercentage,
    method: 'chars_div_4',
    model,
    isExact: false,
  };
}

export const defaultEstimator = new TokenEstimator();
