import React, { useState, useEffect } from 'react';
import { getSettings, updateSettings } from '@/storage/SettingsRepository';
import type { AppSettings } from '@/storage/schema';
import { Save } from 'lucide-react';

export function Settings() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    getSettings().then(setSettings);
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    if (!settings) return;
    
    const { name, value, type } = e.target;
    let finalValue: any = value;
    
    if (type === 'checkbox') {
      finalValue = (e.target as HTMLInputElement).checked;
    } else if (type === 'number') {
      finalValue = parseInt(value, 10);
    }

    const updated = { ...settings, [name]: finalValue };
    setSettings(updated);
    
    // Auto-save
    updateSettings({ [name]: finalValue }).then(() => {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    });
  };

  if (!settings) {
    return <div className="p-8 text-gray-400">Loading settings...</div>;
  }

  return (
    <div className="max-w-2xl mx-auto p-8 flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-semibold text-white tracking-tight">Context Bridge Settings</h1>
        <p className="text-sm text-gray-400 mt-1">Configure how context is captured, stored, and exported.</p>
      </div>

      <div className="glass-panel p-6">
        <h2 className="section-title">Privacy & Security</h2>
        <div className="space-y-4 mt-4">
          <label className="flex items-start gap-3 cursor-pointer">
            <input 
              type="checkbox" 
              name="localOnlyMode" 
              checked={settings.localOnlyMode}
              onChange={handleChange}
              className="mt-1 rounded bg-surface-dark-3 border-white/10 text-bridge-500 focus:ring-bridge-500/50" 
            />
            <div>
              <div className="text-sm font-medium text-gray-200">Local-Only Mode</div>
              <div className="text-xs text-gray-500 mt-0.5">All summarization happens locally in your browser. No data is sent to external APIs.</div>
            </div>
          </label>
          
          <label className="flex items-start gap-3 cursor-pointer">
            <input 
              type="checkbox" 
              name="secretScanning" 
              checked={settings.secretScanning}
              onChange={handleChange}
              className="mt-1 rounded bg-surface-dark-3 border-white/10 text-bridge-500 focus:ring-bridge-500/50" 
            />
            <div>
              <div className="text-sm font-medium text-gray-200">Secret Scanning</div>
              <div className="text-xs text-gray-500 mt-0.5">Scan exports for API keys, tokens, and passwords to prevent accidental leakage.</div>
            </div>
          </label>
        </div>
      </div>

      <div className="glass-panel p-6">
        <h2 className="section-title">Context Processing</h2>
        <div className="grid grid-cols-2 gap-6 mt-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">Compression Level</label>
            <select 
              name="compressionLevel" 
              value={settings.compressionLevel}
              onChange={handleChange}
              className="input-field"
            >
              <option value="light">Light (Preserve more details)</option>
              <option value="moderate">Moderate (Balanced)</option>
              <option value="aggressive">Aggressive (Smaller handoff)</option>
            </select>
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">Preserve Recent Messages</label>
            <input 
              type="number" 
              name="recentMessagesToPreserve" 
              value={settings.recentMessagesToPreserve}
              onChange={handleChange}
              min="1" max="50"
              className="input-field" 
            />
          </div>
        </div>
      </div>
      
      <div className="flex justify-between items-center text-sm text-gray-500 px-2">
        <span>Settings are saved automatically.</span>
        {saved && <span className="flex items-center gap-1 text-status-safe"><Save size={14}/> Saved</span>}
      </div>
    </div>
  );
}
