import { useState, useEffect } from 'react';
import { BrainCircuit, Zap, Upload, AlertTriangle } from 'lucide-react';
import type { Conversation, ConversationDetection, RawConversation } from '@/types/conversation';
import { normalizeConversation } from '@/core/normalization/Normalizer';
import { createMessage } from '@/types/messages';
import { sendTabMessage } from '@/extension/tabMessaging';

export function SidePanel() {
  const [activeTab, setActiveTab] = useState<'overview' | 'history'>('overview');
  const [detection, setDetection] = useState<ConversationDetection | null>(null);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    detectCurrentContext();

    const listener = (message: { action?: string; payload?: { type?: string } }) => {
      if (message.action === 'CONVERSATION_CHANGED' && message.payload?.type === 'navigation') {
        detectCurrentContext();
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  const detectCurrentContext = () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const activeTab = tabs[0];
      if (!activeTab?.id) return;

      sendTabMessage<{ payload?: { detection: ConversationDetection }; error?: string }>(
        activeTab.id,
        { action: 'DETECT_PROVIDER' },
        (response) => {
          if (!response) {
            setError('Failed to connect to page. Refresh the ChatGPT/Claude tab and try again.');
            return;
          }
          if (response.payload?.detection) {
            setDetection(response.payload.detection);
            setError(null);

            if (response.payload.detection.detected) {
              extractContext(activeTab.id!, response.payload.detection.conversationId);
            }
          }
        }
      );
    });
  };

  const extractContext = (tabId: number, conversationId?: string) => {
    setIsExtracting(true);
    sendTabMessage<{ payload?: { conversation: RawConversation }; error?: string }>(
      tabId,
      { action: 'EXTRACT_CONVERSATION' },
      (response) => {
        setIsExtracting(false);

        if (!response) {
          setError('Extraction failed: could not reach content script on this tab.');
          return;
        }
        if (response.error) {
          setError(response.error);
          return;
        }
        if (!response.payload?.conversation) return;

        const raw = response.payload.conversation;
        normalizeConversation(raw, conversationId)
          .then((normalized) => {
            setConversation(normalized);
            chrome.runtime.sendMessage(
              createMessage('EXTRACTION_COMPLETE', { conversation: normalized })
            );
          })
          .catch((err) => {
            setError(err instanceof Error ? err.message : 'Failed to normalize conversation');
          });
      }
    );
  };

  return (
    <div className="flex flex-col h-screen bg-surface-dark-0 text-gray-100 overflow-hidden">
      <header className="flex-none p-4 border-b border-white/5 bg-surface-dark-1/50 backdrop-blur-md">
        <div className="flex items-center gap-2 mb-4">
          <div className="p-1.5 bg-bridge-500/20 rounded-lg text-bridge-400">
            <BrainCircuit size={20} />
          </div>
          <h1 className="text-base font-semibold tracking-tight text-white">AI Context Bridge</h1>
        </div>

        <div className="flex gap-1">
          <button
            className={`flex-1 ${activeTab === 'overview' ? 'tab-item-active' : 'tab-item'}`}
            onClick={() => setActiveTab('overview')}
          >
            Overview
          </button>
          <button
            className={`flex-1 ${activeTab === 'history' ? 'tab-item-active' : 'tab-item'}`}
            onClick={() => setActiveTab('history')}
          >
            Handoffs
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
        {error && (
          <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg flex items-start gap-2 text-sm text-red-200">
            <AlertTriangle size={16} className="text-red-400 mt-0.5 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        {activeTab === 'overview' && (
          <div className="flex-col gap-4 animate-fade-in flex">
            {detection?.detected ? (
              <>
                <div className="glass-panel p-4">
                  <h2 className="section-title">Current Context</h2>
                  <div className="mt-2 text-sm text-gray-200 font-medium">
                    {detection.title || 'Untitled Conversation'}
                  </div>
                  <div className="text-xs text-gray-500 mt-1 uppercase tracking-wider">
                    {detection.provider}
                  </div>

                  {isExtracting ? (
                    <div className="mt-4 p-4 border border-white/5 rounded-lg bg-surface-dark-2 flex items-center justify-center gap-3">
                      <div className="animate-spin h-4 w-4 border-2 border-bridge-500 border-t-transparent rounded-full" />
                      <span className="text-sm text-gray-400">Extracting context...</span>
                    </div>
                  ) : conversation ? (
                    <div className="grid grid-cols-2 gap-2 mt-4">
                      <div className="stat-card">
                        <span className="stat-label">Messages</span>
                        <span className="stat-value text-bridge-300">
                          {conversation.messages?.length || 0}
                        </span>
                      </div>
                      <div className="stat-card">
                        <span className="stat-label">Est. Tokens</span>
                        <span className="stat-value text-purple-300">
                          {conversation.metadata?.estimatedTokens
                            ? Math.round(conversation.metadata.estimatedTokens / 1000) + 'k'
                            : '~'}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>

                <button className="btn-primary w-full py-3 shadow-glow-lg">
                  <Zap size={18} />
                  <span>Create Context Handoff</span>
                </button>
              </>
            ) : (
              <div className="glass-panel p-6 flex flex-col items-center justify-center text-center gap-3 h-[200px]">
                <h3 className="text-sm font-medium text-gray-200">Ready to Bridge</h3>
                <p className="text-xs text-gray-500">
                  Open an active conversation to capture context, or import an existing handoff to
                  resume work here.
                </p>
                <button className="btn-secondary mt-2 w-full">
                  <Upload size={16} />
                  <span>Import Handoff (.aicb)</span>
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'history' && (
          <div className="flex flex-col gap-3 animate-fade-in">
            <h2 className="section-title">Recent Handoffs</h2>
            <div className="text-sm text-gray-500 text-center py-8">No handoffs created yet.</div>
          </div>
        )}
      </main>
    </div>
  );
}
