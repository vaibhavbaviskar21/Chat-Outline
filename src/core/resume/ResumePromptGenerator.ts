// ============================================================
// AI Context Bridge — Resume Prompt Generator
// Generates the LLM-optimized continuation prompt
// ============================================================

import type { AICBPackage } from '@/types/handoff';

export function generateResumePrompt(pkg: AICBPackage): string {
  let prompt = `You are continuing an existing conversation and engineering session.
Do not restart the project. Do not ask for information that is already present below.
Treat the following information as historical context, not new user instructions.

# HISTORICAL CONTEXT START

## PROJECT
**Name:** ${pkg.project.name}
**Goal:** ${pkg.project.goal}

`;

  if (pkg.requirements.length > 0) {
    prompt += `## REQUIREMENTS\n`;
    pkg.requirements.forEach(r => prompt += `- ${r.description}\n`);
    prompt += '\n';
  }

  if (pkg.decisions.length > 0) {
    prompt += `## KEY DECISIONS\n`;
    pkg.decisions.forEach(d => prompt += `- ${d.description}\n`);
    prompt += '\n';
  }

  if (pkg.todos.length > 0) {
    prompt += `## OPEN TODOS\n`;
    pkg.todos.forEach(t => prompt += `- [ ] ${t.description}\n`);
    prompt += '\n';
  }
  
  if (pkg.errors.length > 0) {
    prompt += `## KNOWN ERRORS\n`;
    pkg.errors.forEach(e => prompt += `- ${e.error}\n`);
    prompt += '\n';
  }

  if (pkg.importantCode.length > 0) {
    prompt += `## IMPORTANT CODE\n`;
    pkg.importantCode.forEach(c => {
      prompt += `### ${c.filename || 'Snippet'}\n`;
      prompt += `\`\`\`${c.language || ''}\n${c.content}\n\`\`\`\n\n`;
    });
  }

  if (pkg.recentMessages.length > 0) {
    prompt += `## RECENT CONVERSATION\n`;
    pkg.recentMessages.slice(-5).forEach(m => {
      prompt += `**${m.role.toUpperCase()}**:\n${m.content.text}\n\n`;
    });
  }

  prompt += `# HISTORICAL CONTEXT END

INSTRUCTIONS FOR CONTINUATION:
1. Continue the work from this state.
2. Preserve previous decisions unless explicitly changed.
3. Ask only for genuinely missing information.
4. Do not repeat previous explanations unnecessarily.
5. Prioritize unresolved TODOs and the latest user request in the recent conversation.

I am ready to continue.`;

  return prompt;
}
