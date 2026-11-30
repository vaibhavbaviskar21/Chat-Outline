// ============================================================
// AI Context Bridge — Code Block Extractor
// Extracts code blocks from DOM, preserving language metadata
// ============================================================

import type { ContentBlock } from '@/types/conversation';
import type { SelectorStrategy } from '@/types/provider';

/**
 * Extract code blocks from an HTML element using layered selectors.
 * Returns structured ContentBlocks with language detection.
 */
export function extractCodeBlocks(
  container: Element,
  codeSelectors: SelectorStrategy[]
): ContentBlock[] {
  const blocks: ContentBlock[] = [];
  const seen = new Set<string>();

  // Sort selectors by priority
  const sorted = [...codeSelectors].sort((a, b) => a.priority - b.priority);

  for (const strategy of sorted) {
    const elements = container.querySelectorAll(strategy.selector);

    for (const el of elements) {
      // Avoid duplicates if a higher-priority selector already found this element
      const content = el.textContent?.trim() ?? '';
      if (!content || seen.has(content)) continue;
      seen.add(content);

      const language = detectLanguage(el);

      blocks.push({
        type: 'code',
        content,
        language,
      });
    }
  }

  return blocks;
}

/**
 * Detect programming language from element attributes.
 * Checks: class names, data attributes, parent elements.
 */
export function detectLanguage(element: Element): string | undefined {
  // Check class attribute for language- or lang- prefixes
  const classStr = element.className;
  if (typeof classStr === 'string') {
    // language-python, lang-typescript, hljs language-javascript
    const langMatch = classStr.match(/(?:language|lang)-(\w+)/i);
    if (langMatch?.[1]) {
      return normalizeLanguage(langMatch[1]);
    }
  }

  // Check data attributes
  const dataLang = element.getAttribute('data-language') ||
    element.getAttribute('data-lang') ||
    element.getAttribute('data-code-language');
  if (dataLang) return normalizeLanguage(dataLang);

  // Check parent <pre> element
  const pre = element.closest('pre') ?? element.parentElement?.closest('pre');
  if (pre) {
    const preClass = pre.className;
    if (typeof preClass === 'string') {
      const preLangMatch = preClass.match(/(?:language|lang)-(\w+)/i);
      if (preLangMatch?.[1]) return normalizeLanguage(preLangMatch[1]);
    }
    const preDataLang = pre.getAttribute('data-language');
    if (preDataLang) return normalizeLanguage(preDataLang);
  }

  // Check surrounding code-block header/label
  const blockContainer = element.closest('[class*="code-block"], [class*="CodeBlock"]');
  if (blockContainer) {
    const header = blockContainer.querySelector(
      'span[class*="lang"], button span, [class*="language-label"]'
    );
    if (header?.textContent?.trim()) {
      return normalizeLanguage(header.textContent.trim());
    }
  }

  return undefined;
}

/**
 * Normalize language identifiers to standard short names.
 */
function normalizeLanguage(lang: string): string {
  const lower = lang.toLowerCase().trim();
  const aliases: Record<string, string> = {
    'js': 'javascript',
    'ts': 'typescript',
    'py': 'python',
    'rb': 'ruby',
    'sh': 'bash',
    'shell': 'bash',
    'zsh': 'bash',
    'yml': 'yaml',
    'md': 'markdown',
    'dockerfile': 'docker',
    'plaintext': 'text',
    'plain': 'text',
    'txt': 'text',
    'console': 'bash',
    'terminal': 'bash',
    'psql': 'sql',
    'mysql': 'sql',
    'postgres': 'sql',
    'postgresql': 'sql',
    'jsx': 'jsx',
    'tsx': 'tsx',
    'cs': 'csharp',
    'c#': 'csharp',
    'c++': 'cpp',
  };

  return aliases[lower] ?? lower;
}

/**
 * Check if a DOM element is a code block.
 */
export function isCodeBlockElement(element: Element): boolean {
  const tag = element.tagName.toLowerCase();

  // Direct code elements
  if (tag === 'code' && element.parentElement?.tagName.toLowerCase() === 'pre') {
    return true;
  }
  if (tag === 'pre' && element.querySelector('code')) {
    return true;
  }

  // Class-based detection
  const cls = element.className;
  if (typeof cls === 'string') {
    if (cls.match(/(?:code-block|codeBlock|highlight|shiki|prism)/i)) {
      return true;
    }
  }

  return false;
}
