const questionNumber = /^\s*(?:q(?:uestion)?\s*\.?\s*(?:no\.?\s*)?|\()?(\d{1,3})(?=[\s.():–—-]|$)/i;
const questionQuery = /^(?:q(?:uestion)?\s*\.?\s*(?:no\.?\s*)?)?(\d{1,3})$/i;

export function matchesSection(title: string, query: string, normalizedQuery = query.toLowerCase()): boolean {
  if (!normalizedQuery) return false;
  const number = normalizedQuery.match(questionQuery)?.[1];
  const headingNumber = number && title.match(questionNumber)?.[1];
  if (number && headingNumber) return Number(headingNumber) === Number(number);
  return title.toLowerCase().includes(normalizedQuery);
}

export function excerptAt(text: string, query: string): { before: string; match: string; after: string } | undefined {
  const offset = text.toLowerCase().indexOf(query);
  if (!query || offset < 0) return;
  const start = Math.max(0, offset - 42);
  const end = Math.min(text.length, offset + query.length + 76);
  return {
    before: (start ? '…' : '') + text.slice(start, offset),
    match: text.slice(offset, offset + query.length),
    after: text.slice(offset + query.length, end) + (end < text.length ? '…' : ''),
  };
}
