// AISettings.tsx - Control panel for AI features
import React, { useState, useEffect } from 'react';
import { Sparkles, Zap, FileText, X } from 'lucide-react';

interface AISettingsProps {
  isOpen: boolean;
  onClose: () => void;
}

// Store settings in localStorage
const AI_SETTINGS_KEY = 'ezwrite_ai_settings';

export interface AISettings {
  aiEnabled: boolean;
  inlineSuggestionsEnabled: boolean;
  documentAnalysisEnabled: boolean;
}

const defaultSettings: AISettings = {
  aiEnabled: true,
  inlineSuggestionsEnabled: true,
  documentAnalysisEnabled: true,
};

// Get settings from localStorage
export const getAISettings = (): AISettings => {
  try {
    const saved = localStorage.getItem(AI_SETTINGS_KEY);
    if (saved) {
      return { ...defaultSettings, ...JSON.parse(saved) };
    }
  } catch (error) {
    console.error('Error loading AI settings:', error);
  }
  return defaultSettings;
};

// Save settings to localStorage
export const saveAISettings = (settings: AISettings) => {
  try {
    localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(settings));
  } catch (error) {
    console.error('Error saving AI settings:', error);
  }
};

const AISettingsPanel: React.FC<AISettingsProps> = ({ isOpen, onClose }) => {
  const [settings, setSettings] = useState<AISettings>(getAISettings());

  useEffect(() => {
    if (isOpen) {
      setSettings(getAISettings());
    }
  }, [isOpen]);

  const handleToggle = (key: keyof AISettings) => {
    const newSettings = { ...settings, [key]: !settings[key] };
    
    // If disabling main AI, disable all sub-features
    if (key === 'aiEnabled' && !newSettings.aiEnabled) {
      newSettings.inlineSuggestionsEnabled = false;
      newSettings.documentAnalysisEnabled = false;
    }
    
    // If enabling sub-feature, enable main AI
    if ((key === 'inlineSuggestionsEnabled' || key === 'documentAnalysisEnabled') && 
        newSettings[key]) {
      newSettings.aiEnabled = true;
    }
    
    setSettings(newSettings);
    saveAISettings(newSettings);
    
    // Reload page to apply settings
    if (key === 'aiEnabled' || key === 'inlineSuggestionsEnabled') {
      setTimeout(() => {
        window.location.reload();
      }, 500);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-black bg-opacity-50 z-[9998]"
        onClick={onClose}
      />
      
      {/* Modal */}
      <div className="fixed top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 bg-white rounded-lg shadow-2xl z-[9999] w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b">
          <div className="flex items-center gap-2">
            <Sparkles className="text-blue-600" size={20} />
            <h2 className="text-lg font-semibold">AI Settings</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 hover:bg-gray-100 rounded transition"
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          {/* Master AI Toggle */}
          <div className="flex items-start justify-between p-3 bg-gradient-to-r from-blue-50 to-purple-50 rounded-lg">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <Sparkles size={18} className="text-blue-600" />
                <h3 className="font-medium">AI Features</h3>
              </div>
              <p className="text-xs text-gray-600">
                Enable or disable all AI-powered features
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer ml-3">
              <input
                type="checkbox"
                checked={settings.aiEnabled}
                onChange={() => handleToggle('aiEnabled')}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-500 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
            </label>
          </div>

          {/* Inline Suggestions */}
          <div className={`flex items-start justify-between p-3 rounded-lg border ${
            !settings.aiEnabled ? 'opacity-50 bg-gray-50' : 'bg-white'
          }`}>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <Zap size={16} className="text-yellow-600" />
                <h3 className="font-medium text-sm">Inline Suggestions</h3>
              </div>
              <p className="text-xs text-gray-600">
                Show AI text completions as you type (gray ghost text)
              </p>
              <p className="text-xs text-blue-600 mt-1">
                💰 Uses ~600 tokens/minute
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer ml-3">
              <input
                type="checkbox"
                checked={settings.inlineSuggestionsEnabled}
                onChange={() => handleToggle('inlineSuggestionsEnabled')}
                disabled={!settings.aiEnabled}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-500 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"></div>
            </label>
          </div>

          {/* Document Analysis */}
          <div className={`flex items-start justify-between p-3 rounded-lg border ${
            !settings.aiEnabled ? 'opacity-50 bg-gray-50' : 'bg-white'
          }`}>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <FileText size={16} className="text-green-600" />
                <h3 className="font-medium text-sm">Document Analysis</h3>
              </div>
              <p className="text-xs text-gray-600">
                AI panel can analyze document and provide suggestions
              </p>
              <p className="text-xs text-blue-600 mt-1">
                💰 Manual trigger only (on-demand)
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer ml-3">
              <input
                type="checkbox"
                checked={settings.documentAnalysisEnabled}
                onChange={() => handleToggle('documentAnalysisEnabled')}
                disabled={!settings.aiEnabled}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-500 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"></div>
            </label>
          </div>

          {/* Info */}
          <div className="p-3 bg-yellow-50 rounded-lg border border-yellow-200">
            <p className="text-xs text-yellow-800">
              <strong>💡 Tip:</strong> Disable inline suggestions to save tokens if you're on a tight budget. You can still use AI commands (slash commands, floating toolbar) on-demand!
            </p>
          </div>

          {/* Token Usage Estimate */}
          <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
            <h4 className="text-xs font-medium text-blue-900 mb-2">Estimated Token Usage:</h4>
            <div className="space-y-1 text-xs text-blue-800">
              {settings.inlineSuggestionsEnabled && (
                <div>• Inline: ~600 tokens/minute</div>
              )}
              {settings.documentAnalysisEnabled && (
                <div>• Analysis: ~1,500 tokens per analysis (manual)</div>
              )}
              <div className="font-medium mt-2">
                Total: ~{
                  (settings.inlineSuggestionsEnabled ? 600 : 0)
                } tokens/min (auto) + on-demand features
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t bg-gray-50 rounded-b-lg">
          <button
            onClick={onClose}
            className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
          >
            Done
          </button>
        </div>
      </div>
    </>
  );
};

export default AISettingsPanel;
