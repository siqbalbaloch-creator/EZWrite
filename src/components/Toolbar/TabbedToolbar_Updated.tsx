import React, { useState } from 'react';
import { Editor } from '@tiptap/react';
import FormatTab from './FormatTab';
import InsertTab from './InsertTab';

interface TabbedToolbarProps {
  editor: Editor | null;
}

type TabType = 'Format' | 'Insert' | 'Tools';

const TabbedToolbar: React.FC<TabbedToolbarProps> = ({ editor }) => {
  const [activeTab, setActiveTab] = useState<TabType>('Format');

  const tabs: TabType[] = ['Format', 'Insert', 'Tools'];

  return (
    <div className="bg-white border-b border-gray-300">
      {/* Tab Navigation */}
      <div className="flex items-center px-4 border-b border-gray-200">
        {tabs.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm font-medium transition-colors relative ${
              activeTab === tab
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="py-2">
        {activeTab === 'Format' && <FormatTab editor={editor} />}
        {activeTab === 'Insert' && <InsertTab editor={editor} />}
        {activeTab === 'Tools' && (
          <div className="px-4 text-gray-500 text-sm">
            Tools tab coming soon...
          </div>
        )}
      </div>
    </div>
  );
};

export default TabbedToolbar;
