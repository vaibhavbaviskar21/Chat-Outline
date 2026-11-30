// ============================================================
// AI Context Bridge — Message Hasher
// Generates stable hashes for deduplication
// ============================================================

/**
 * Generates a SHA-256 hash for a message to detect duplicates or edits.
 * Uses Web Crypto API.
 */
export async function hashMessage(role: string, textContent: string): Promise<string> {
  const data = `${role}:${textContent}`;
  const encoder = new TextEncoder();
  const dataBuffer = encoder.encode(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}
