import { useEffect, useState } from 'react';
import { Bot, RefreshCcw, FileUp, Settings, ArrowRight, BrainCircuit } from 'lucide-react';
import type { ConversationDetection } from '@/types/conversation';


export function App() {
  const [detection, setDetection] = useState<ConversationDetection | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const activeTab = tabs[0];
      if (activeTab?.id) {
        chrome.tabs.sendMessage(
          activeTab.id,
          { action: 'DETECT_PROVIDER' },
          (response) => {
            if (response?.payload?.detection) {
              setDetection(response.payload.detection);
            }
            setLoading(false);
          }
        );
      } else {
        setLoading(false);
      }
    });
  }, []);

  const openSidePanel = () => {
    chrome.runtime.sendMessage({ action: 'OPEN_SIDE_PANEL' });
    window.close();
  };

  const openOptions = () => {
    chrome.runtime.openOptionsPage();
  };

  return (
    <div className="flex flex-col h-full bg-surface-dark-0 text-gray-100 p-4">
      <header className="flex items-center justify-between mb-6 pb-4 border-b border-white/5">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-bridge-500/20 rounded-lg text-bridge-400">
            <BrainCircuit size={20} />
          </div>
          <h1 className="text-base font-semibold tracking-tight text-white">Context Bridge</h1>
        </div>
        <button onClick={openOptions} className="p-2 text-gray-400 hover:text-white rounded-lg hover:bg-surface-dark-2 transition-colors" title="Settings">
          <Settings size={18} />
        </button>
      </header>

      <main className="flex-1 flex flex-col gap-4">
        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="animate-pulse-soft text-gray-500">Detecting context...</div>
          </div>
        ) : detection?.detected ? (
          <>
            <div className="glass-panel p-4 flex flex-col gap-3">
              <div className="flex items-center gap-2 mb-1">
                <Bot size={16} className={detection.provider === 'claude' ? 'text-orange-400' : 'text-emerald-400'} />
                <span className="text-xs font-medium text-gray-400 uppercase tracking-wider">
                  {detection.provider} Active
                </span>
              </div>
              <h2 className="text-sm font-medium text-gray-200 line-clamp-2">
                {detection.title || 'Current Conversation'}
              </h2>
              
              <div className="flex justify-between items-end mt-2">
                <div className="flex flex-col gap-1">
                  <span className="text-2xs text-gray-500 uppercase tracking-wider">Messages</span>
                  <span className="text-lg font-semibold text-bridge-400">{detection.messageCount || 0}</span>
                </div>
              </div>
            </div>

            <button 
              onClick={openSidePanel}
              className="btn-primary w-full group mt-2"
            >
              <span>Open Bridge Panel</span>
              <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
            </button>
          </>
        ) : (
          <div className="glass-panel p-6 flex flex-col items-center justify-center text-center gap-3 h-[240px]">
            <div className="p-3 bg-surface-dark-2 rounded-full text-gray-400 mb-2">
              <Bot size={24} />
            </div>
            <h3 className="text-sm font-medium text-gray-200">No AI Context Detected</h3>
            <p className="text-xs text-gray-500 leading-relaxed max-w-[240px]">
              Open a conversation on Claude or ChatGPT to capture and bridge your context.
            </p>
          </div>
        )}

        <div className="mt-auto pt-4 border-t border-white/5 flex flex-col gap-2">
          <button onClick={openSidePanel} className="btn-secondary w-full justify-start text-left">
            <FileUp size={16} className="text-bridge-400" />
            <span>Import Handoff Package</span>
          </button>
          <button onClick={openSidePanel} className="btn-secondary w-full justify-start text-left">
            <RefreshCcw size={16} className="text-gray-400" />
            <span>Manage Handoff History</span>
          </button>
        </div>
      </main>
    </div>
  );
}
