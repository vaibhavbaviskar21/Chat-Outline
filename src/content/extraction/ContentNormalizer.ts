// ============================================================
// AI Context Bridge — Content Normalizer
// Converts DOM elements to structured MessageContent
// Preserves markdown, code, headings, lists, tables
// ============================================================

import type { ContentBlock, MessageContent } from '@/types/conversation';
import { isCodeBlockElement, detectLanguage } from './CodeBlockExtractor';
import type { SelectorStrategy } from '@/types/provider';

/**
 * Convert a DOM element containing a message body to structured MessageContent.
 * Preserves formatting hierarchy rather than flattening to plain text.
 */
export function normalizeContent(
  element: Element,
  codeSelectors: SelectorStrategy[]
): MessageContent {
  const blocks: ContentBlock[] = [];
  const textParts: string[] = [];

  // Walk the DOM tree and extract structured blocks
  walkElement(element, blocks, textParts, codeSelectors);

  // Build plain text fallback
  const text = textParts.join('\n').replace(/\n{3,}/g, '\n\n').trim();

  return { text, blocks };
}

/**
 * Recursively walk DOM nodes to extract content blocks.
 */
function walkElement(
  node: Node,
  blocks: ContentBlock[],
  textParts: string[],
  codeSelectors: SelectorStrategy[]
): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    if (text.trim()) {
      textParts.push(text);
    }
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;

  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  // ── Code blocks ──
  if (isCodeBlockElement(el)) {
    const codeContent = el.textContent?.trim() ?? '';
    if (codeContent) {
      const codeEl = el.querySelector('code') ?? el;
      const language = detectLanguage(codeEl);
      blocks.push({ type: 'code', content: codeContent, language });
      textParts.push(`\`\`\`${language ?? ''}\n${codeContent}\n\`\`\``);
    }
    return; // Don't recurse into code blocks
  }

  // ── Inline code ──
  if (tag === 'code') {
    const text = el.textContent?.trim() ?? '';
    if (text) {
      textParts.push(`\`${text}\``);
    }
    return;
  }

  // ── Headings ──
  if (/^h[1-6]$/.test(tag)) {
    const level = parseInt(tag[1]!, 10);
    const text = el.textContent?.trim() ?? '';
    if (text) {
      blocks.push({ type: 'heading', content: text, level });
      textParts.push(`${'#'.repeat(level)} ${text}`);
    }
    return;
  }

  // ── Tables ──
  if (tag === 'table') {
    const tableContent = extractTableContent(el);
    if (tableContent) {
      blocks.push({ type: 'table', content: tableContent });
      textParts.push(tableContent);
    }
    return;
  }

  // ── Blockquotes ──
  if (tag === 'blockquote') {
    const text = el.textContent?.trim() ?? '';
    if (text) {
      blocks.push({ type: 'quote', content: text });
      textParts.push(text.split('\n').map((l) => `> ${l}`).join('\n'));
    }
    return;
  }

  // ── Lists ──
  if (tag === 'ul' || tag === 'ol') {
    const listContent = extractListContent(el, tag === 'ol');
    if (listContent) {
      blocks.push({ type: 'list', content: listContent, ordered: tag === 'ol' });
      textParts.push(listContent);
    }
    return;
  }

  // ── Images ──
  if (tag === 'img') {
    const alt = el.getAttribute('alt') ?? '[image]';
    const src = el.getAttribute('src') ?? '';
    blocks.push({ type: 'image', content: src, alt });
    textParts.push(`![${alt}](${src})`);
    return;
  }

  // ── Paragraphs and divs — recurse ──
  if (tag === 'p') {
    const childBlocks: ContentBlock[] = [];
    const childText: string[] = [];
    for (const child of el.childNodes) {
      walkElement(child, childBlocks, childText, codeSelectors);
    }
    blocks.push(...childBlocks);
    if (childText.length > 0) {
      const text = childText.join('');
      if (text.trim() && !childBlocks.length) {
        blocks.push({ type: 'text', content: text.trim() });
      }
      textParts.push(text);
    }
    textParts.push('\n');
    return;
  }

  // ── Strong / Bold ──
  if (tag === 'strong' || tag === 'b') {
    const text = el.textContent?.trim() ?? '';
    if (text) textParts.push(`**${text}**`);
    return;
  }

  // ── Emphasis / Italic ──
  if (tag === 'em' || tag === 'i') {
    const text = el.textContent?.trim() ?? '';
    if (text) textParts.push(`*${text}*`);
    return;
  }

  // ── Links ──
  if (tag === 'a') {
    const text = el.textContent?.trim() ?? '';
    const href = el.getAttribute('href') ?? '';
    if (text && href) {
      textParts.push(`[${text}](${href})`);
    } else if (text) {
      textParts.push(text);
    }
    return;
  }

  // ── Line breaks ──
  if (tag === 'br') {
    textParts.push('\n');
    return;
  }

  // ── Horizontal rules ──
  if (tag === 'hr') {
    textParts.push('\n---\n');
    return;
  }

  // ── Default: recurse into children ──
  for (const child of el.childNodes) {
    walkElement(child, blocks, textParts, codeSelectors);
  }
}

/**
 * Extract table content as markdown-formatted text.
 */
function extractTableContent(table: Element): string {
  const rows = table.querySelectorAll('tr');
  if (rows.length === 0) return '';

  const lines: string[] = [];

  rows.forEach((row, rowIndex) => {
    const cells = row.querySelectorAll('th, td');
    const cellTexts = Array.from(cells).map(
      (cell) => cell.textContent?.trim() ?? ''
    );
    lines.push(`| ${cellTexts.join(' | ')} |`);

    // Add separator after header row
    if (rowIndex === 0) {
      const separator = cellTexts.map(() => '---').join(' | ');
      lines.push(`| ${separator} |`);
    }
  });

  return lines.join('\n');
}

/**
 * Extract list content as markdown-formatted text.
 */
function extractListContent(list: Element, ordered: boolean): string {
  const items = list.querySelectorAll(':scope > li');
  const lines: string[] = [];

  items.forEach((item, index) => {
    const text = item.textContent?.trim() ?? '';
    const prefix = ordered ? `${index + 1}.` : '-';
    lines.push(`${prefix} ${text}`);
  });

  return lines.join('\n');
}
