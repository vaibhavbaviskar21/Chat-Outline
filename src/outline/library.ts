export const libraryPrefix = 'study:';

export type LibraryItem = { label: string; collection: string } & (
  { kind: 'chat'; route: string } | { kind: 'prompt'; text: string }
);

export function libraryRoute(route: string): boolean {
  return /^\/(?:g\/[\w-]+\/)?c\/[\w-]+\/?$/.test(route);
}

export function libraryItems(entries: Record<string, unknown>): Array<[string, LibraryItem]> {
  return Object.entries(entries).flatMap(([key, value]) => {
    if (!key.startsWith(libraryPrefix) || !value || typeof value !== 'object') return [];
    const item = value as Partial<LibraryItem>;
    if (typeof item.label !== 'string' || typeof item.collection !== 'string') return [];
    if ((item.kind === 'chat' && typeof item.route === 'string' && libraryRoute(item.route)) ||
      (item.kind === 'prompt' && typeof item.text === 'string' && item.text.trim())) return [[key, item as LibraryItem]];
    return [];
  });
}
