import { beforeAll, vi } from 'vitest';

// Mock Web Crypto API for tests
beforeAll(() => {
  if (!globalThis.crypto) {
    (globalThis as any).crypto = {
      subtle: {
        digest: async (_algorithm: string, _data: Uint8Array) => {
          // Dummy hash implementation for tests
          return new Uint8Array(32).buffer;
        }
      },
      randomUUID: () => 'test-uuid-1234-5678-90ab',
    };
  }
  
  // Mock Chrome Extension API
  (globalThis as any).chrome = {
    runtime: {
      sendMessage: vi.fn(),
      onMessage: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      }
    },
    tabs: {
      query: vi.fn(),
      sendMessage: vi.fn(),
    },
    sidePanel: {
      open: vi.fn(),
      setPanelBehavior: vi.fn(),
    },
    contextMenus: {
      create: vi.fn(),
      onClicked: {
        addListener: vi.fn(),
      }
    }
  };
});
