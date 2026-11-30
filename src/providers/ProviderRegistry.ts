// ============================================================
// AI Context Bridge — Provider Registry
// Manages registration and URL-based lookup of provider adapters
// ============================================================

import type { AIProviderAdapter, ProviderRegistryInterface } from '@/types/provider';
import type { ProviderId } from '@/types/conversation';
import { Logger } from '@/core/logging/Logger';

const log = new Logger('ProviderRegistry');

export class ProviderRegistry implements ProviderRegistryInterface {
  private adapters: Map<ProviderId, AIProviderAdapter> = new Map();

  register(adapter: AIProviderAdapter): void {
    if (this.adapters.has(adapter.id)) {
      log.warn(`Adapter '${adapter.id}' already registered, replacing`);
    }
    this.adapters.set(adapter.id, adapter);
    log.info(`Registered provider adapter: ${adapter.name} (${adapter.id}) v${adapter.version}`);
  }

  unregister(id: ProviderId): void {
    this.adapters.delete(id);
    log.info(`Unregistered provider adapter: ${id}`);
  }

  getAdapter(url: string): AIProviderAdapter | null {
    for (const adapter of this.adapters.values()) {
      if (adapter.matches(url)) {
        return adapter;
      }
    }
    return null;
  }

  getAdapterById(id: ProviderId): AIProviderAdapter | null {
    return this.adapters.get(id) ?? null;
  }

  getAllAdapters(): AIProviderAdapter[] {
    return Array.from(this.adapters.values());
  }

  getRegisteredIds(): ProviderId[] {
    return Array.from(this.adapters.keys());
  }
}

// Singleton instance
export const providerRegistry = new ProviderRegistry();
