import React, { useEffect, useRef, useState } from 'react';
import { BarChart3, Calculator, RotateCcw, Send, Settings, Sparkles, Table } from 'lucide-react';
import { useSpreadsheetStore } from '../../stores/spreadsheetStore';
import { aiService } from '../../Services/aiService';
import '../AI/AIAssistantPanel.css';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  prompt?: string;
  actionType?: 'formula' | 'analysis';
}

const stripHTMLTags = (html: string): string => {
  return html
    .replace(/<html[^>]*>/gi, '')
    .replace(/<\/html>/gi, '')
    .replace(/<body[^>]*>/gi, '')
    .replace(/<\/body>/gi, '')
    .replace(/^<p[^>]*>/gi, '')
    .replace(/<\/p>$/gi, '')
    .trim();
};

export const QuantumSheetAIPanel: React.FC = () => {
  const [width, setWidth] = useState(380);
  const [isResizing, setIsResizing] = useState(false);
  const [message, setMessage] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);

  const panelRef = useRef<HTMLDivElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const { selectedCells, activeCell, getCell, setCellFormula, cells } = useSpreadsheetStore();

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const examplePrompts = [
    'Write a formula to sum selected cells',
    'Find the average of the selection',
    'Suggest how to clean this dataset',
    'Explain what this formula does',
    'Suggest a chart for this data',
  ];

  const buildSpreadsheetContext = (): string => {
    const parts: string[] = [];
    parts.push(`Active cell: ${activeCell || 'None'}`);

    if (selectedCells.size > 0) {
      const ids = Array.from(selectedCells);
      parts.push(`Selected cells (${selectedCells.size}): ${ids.slice(0, 15).join(', ')}${ids.length > 15 ? '…' : ''}`);

      const samples = ids.slice(0, 30).map((id) => {
        const cell = getCell(id);
        const value = cell?.formula ?? cell?.value ?? '';
        return `${id}=${value}`;
      });
      parts.push(`Sample values:\n${samples.join('\n')}`);
    }

    const filledCells = Array.from(cells.values()).filter((c) => c.value !== '').length;
    const formulaCells = Array.from(cells.values()).filter((c) => c.formula).length;
    parts.push(`Sheet stats: ${filledCells} filled, ${formulaCells} formulas`);

    return parts.join('\n');
  };

  const executeAICommand = async (userPrompt: string) => {
    setIsProcessing(true);
    setChatHistory((prev) => [...prev, { role: 'user', content: userPrompt }]);

    try {
      const context = buildSpreadsheetContext();
      const command = `You are QuantumSheet AI, a spreadsheet assistant.

Context:
${context}

User request: "${userPrompt}"

Rules:
- If a formula is appropriate, return ONLY the formula starting with "=".
- If the user asks for analysis/steps, return concise plain text.
- Do NOT return JSON, markdown fences, or extra commentary.`;

      const result = await aiService.executeCommand(command, '<p></p>');
      const raw = (result.newContent ?? result.message ?? '').trim();
      const response = stripHTMLTags(raw) || result.message;

      const actionType: ChatMessage['actionType'] = response.startsWith('=') ? 'formula' : 'analysis';

      setChatHistory((prev) => [
        ...prev,
        { role: 'assistant', content: response, prompt: userPrompt, actionType },
      ]);
    } catch (err) {
      console.error('QuantumSheet AI failed:', err);
      setChatHistory((prev) => [
        ...prev,
        { role: 'assistant', content: 'Sorry — AI request failed. Please try again.' },
      ]);
    } finally {
      setIsProcessing(false);
    }
  };

  const applyFormula = (formula: string) => {
    if (!activeCell) {
      alert('Select an active cell to apply this formula.');
      return;
    }
    setCellFormula(activeCell, formula);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim() || isProcessing) return;
    const prompt = message.trim();
    setMessage('');
    executeAICommand(prompt);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsResizing(true);
    e.preventDefault();
  };

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      const newWidth = e.clientX;
      setWidth(Math.min(Math.max(newWidth, 250), 600));
    };

    const handleMouseUp = () => setIsResizing(false);

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  const isChatEmpty = chatHistory.length === 0;

  return (
    <>
      <div ref={panelRef} className="ai-assistant-panel-improved" style={{ width: `${width}px` }}>
        <div className="ai-panel-header">
          <div className="ai-panel-title">
            <Table className="ai-panel-icon" size={20} />
            <span>QuantumSheet AI</span>
          </div>
          <button className="ai-panel-settings-btn">
            <Settings size={18} />
          </button>
        </div>

        <div className="ai-panel-content">
          {isChatEmpty ? (
            <div className="ai-centered-layout">
              <div className="ai-welcome-centered">
                <Sparkles className="ai-welcome-icon-plain" size={48} />
                <h3 className="ai-welcome-title">AI-Powered Spreadsheet</h3>
                <p className="ai-welcome-subtitle">Ask about formulas, analysis, and data cleanup.</p>
              </div>

              <div className="ai-input-centered">
                <form onSubmit={handleSubmit} className="ai-chat-input-form">
                  <div className="ai-chat-input-wrapper">
                    <input
                      ref={inputRef}
                      type="text"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Ask AI about your sheet..."
                      className="ai-chat-input"
                      disabled={isProcessing}
                    />
                    <button
                      type="submit"
                      className="ai-chat-send-btn"
                      disabled={!message.trim() || isProcessing}
                      title="Send (Enter)"
                    >
                      {isProcessing ? <div className="ai-loading-spinner" /> : <Send size={18} />}
                    </button>
                  </div>
                </form>
              </div>

              <div className="ai-examples">
                <div className="ai-examples-label">Quick Actions:</div>
                <div className="ai-examples-grid">
                  {examplePrompts.map((p, idx) => (
                    <button key={idx} className="ai-example-chip" onClick={() => setMessage(p)} disabled={isProcessing}>
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="ai-chat-history">
              {chatHistory.map((msg, idx) => (
                <div key={idx} className={`ai-chat-message ${msg.role}`}>
                  <div className="ai-chat-message-content">
                    <div className="ai-message-text">{msg.content}</div>

                    {msg.role === 'assistant' && msg.actionType === 'formula' && (
                      <div className="ai-action-buttons">
                        <button className="ai-action-btn ai-insert-btn" onClick={() => applyFormula(msg.content)}>
                          <Calculator size={16} />
                          <span>Apply Formula</span>
                        </button>
                        <button
                          className="ai-action-btn ai-redo-btn"
                          onClick={() => msg.prompt && executeAICommand(msg.prompt)}
                          disabled={isProcessing}
                        >
                          <RotateCcw size={16} />
                          <span>Redo</span>
                        </button>
                      </div>
                    )}

                    {msg.role === 'assistant' && msg.actionType === 'analysis' && (
                      <div className="ai-action-buttons">
                        <button
                          className="ai-action-btn ai-redo-btn"
                          onClick={() => msg.prompt && executeAICommand(msg.prompt)}
                          disabled={isProcessing}
                        >
                          <RotateCcw size={16} />
                          <span>Redo</span>
                        </button>
                        <button className="ai-action-btn ai-insert-btn" onClick={() => alert('Chart creation coming soon!')}>
                          <BarChart3 size={16} />
                          <span>Chart</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
          )}
        </div>

        {!isChatEmpty && (
          <div className="ai-input-container">
            <form onSubmit={handleSubmit} className="ai-chat-input-form">
              <div className="ai-chat-input-wrapper">
                <input
                  ref={inputRef}
                  type="text"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Ask AI about your sheet..."
                  className="ai-chat-input"
                  disabled={isProcessing}
                />
                <button type="submit" className="ai-chat-send-btn" disabled={!message.trim() || isProcessing}>
                  {isProcessing ? <div className="ai-loading-spinner" /> : <Send size={18} />}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      <div
        className={`ai-panel-resize-handle ${isResizing ? 'resizing' : ''}`}
        onMouseDown={handleMouseDown}
        title="Drag to resize"
      />
    </>
  );
};

