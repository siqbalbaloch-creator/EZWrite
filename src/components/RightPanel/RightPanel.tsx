// RightPanel.tsx - Actions panel with table embeds refresh wiring

import React from 'react';
import { useEditorStore } from '../../stores/editorStore';
import { useSyncStatus, useReportEmbeds, useChartManagement } from '../../hooks/useDataIntegration';
import { useDataStoreStore } from '../../stores/dataStoreStore';
import {
  ChevronLeft,
  ChevronRight,
  Table,
  BarChart3,
  FileText,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Plus,
  Sparkles,
  Download,
  FileSpreadsheet,
  Presentation as PresentationIcon,
  Lightbulb,
  Zap,
  Settings,
} from 'lucide-react';
import './RightPanel.css';
import { useSpreadsheetStore, getCellId } from '../../stores/spreadsheetStore';

interface ActionButton {
  id: string;
  icon: React.ReactNode;
  label: string;
  description: string;
  action: () => void;
  variant: 'primary' | 'secondary' | 'success' | 'warning';
  disabled?: boolean;
}

interface RightPanelProps {
  isOpen: boolean;
  onToggle: () => void;
}

export const RightPanel: React.FC<RightPanelProps> = ({ isOpen, onToggle }) => {
  const { getActiveDocument } = useEditorStore();
  const activeDoc = getActiveDocument();

  const { outdatedItems, outdatedCount, refreshItem, refreshAll } = useSyncStatus();
  const { embedTable, embedChart, availableTables, availableCharts } = useReportEmbeds(activeDoc?.id || '');
  const { createChart } = useChartManagement();
  const { getAllTables, getAllCharts, autoRefreshReportEmbeds, setAutoRefreshReportEmbeds } = useDataStoreStore();

  // Avoid storing derived "health" in local state to prevent render loops.
  const tablesCount = getAllTables().length;
  const chartsCount = getAllCharts().length;
  const health = {
    spreadsheet: tablesCount > 0 ? ('current' as const) : ('empty' as const),
    report: outdatedCount > 0 ? ('outdated' as const) : (chartsCount > 0 ? ('current' as const) : ('empty' as const)),
    presentation: 'not-generated' as const,
  };

  const getContextActions = (): ActionButton[] => {
    if (!activeDoc) return [];

    switch (activeDoc.type) {
      case 'spreadsheet':
        return [
          {
            id: 'create-chart',
            icon: <BarChart3 size={16} />,
            label: 'Create Chart',
            description: 'Generate chart from selected data',
            action: () => {
              if (!activeDoc) return;
              const tables = getAllTables();
              const table = tables.find((t) => t.name === `Sheet_${activeDoc.id}`) ?? tables[0];
              if (!table) {
                alert('Please add data to the spreadsheet first');
                return;
              }

              const selectedCells = useSpreadsheetStore.getState().selectedCells;
              const activeCell = useSpreadsheetStore.getState().activeCell;
              const ids =
                selectedCells.size > 0
                  ? Array.from(selectedCells)
                  : activeCell
                    ? [activeCell]
                    : [];

              if (ids.length < 2) {
                alert('Select a data range (at least 2 cells) to create a chart.');
                return;
              }

              let minRow = Infinity;
              let maxRow = -Infinity;
              let minCol = Infinity;
              let maxCol = -Infinity;
              ids.forEach((id) => {
                const m = id.match(/^([A-Z]+)(\d+)$/);
                if (!m) return;
                const colLetters = m[1];
                const row = parseInt(m[2], 10) - 1;
                let col = 0;
                for (let i = 0; i < colLetters.length; i++) col = col * 26 + (colLetters.charCodeAt(i) - 64);
                col--;
                minRow = Math.min(minRow, row);
                maxRow = Math.max(maxRow, row);
                minCol = Math.min(minCol, col);
                maxCol = Math.max(maxCol, col);
              });

              const start = getCellId(minRow, minCol);
              const end = getCellId(maxRow, maxCol);
              const range = start === end ? start : `${start}:${end}`;

              const chart = createChart(`Chart ${range}`, table.id, range, 'bar');
              console.log('Chart created:', chart.id);
              alert(`Chart created from range ${range}`);
            },
            variant: 'primary',
          },
          {
            id: 'insert-table-report',
            icon: <FileText size={16} />,
            label: 'Insert Table in Report',
            description: 'Add selected data to report',
            action: () => {
              const tables = getAllTables();
              if (tables.length > 0) {
                alert('Switch to a Report document to insert the table');
              } else {
                alert('No tables available. Create data in spreadsheet first.');
              }
            },
            variant: 'secondary',
          },
        ];

      case 'report':
        return [
          {
            id: 'refresh-chart',
            icon: <RefreshCw size={16} />,
            label: `Refresh ${outdatedCount > 0 ? `(${outdatedCount} items)` : 'All'}`,
            description: outdatedCount > 0
              ? `Update ${outdatedCount} outdated item${outdatedCount > 1 ? 's' : ''}`
              : 'All content is up to date',
            action: () => {
              console.log(`Refreshing embeds (flagged: ${outdatedCount})`);
              refreshAll();
              (window as any).refreshReportEmbeds?.();
              alert(`Refreshed ${outdatedCount} item${outdatedCount > 1 ? 's' : ''}!`);
            },
            variant: outdatedCount > 0 ? 'warning' : 'secondary',
            disabled: false,
          },
          {
            id: 'insert-table',
            icon: <Table size={16} />,
            label: 'Insert Table',
            description: `${availableTables.length} table${availableTables.length !== 1 ? 's' : ''} available`,
            action: () => {
              if (availableTables.length > 0) {
                const table = availableTables[0];
                const embed = embedTable(table.id);
                console.log('Embed link created:', embed?.id);

                if ((window as any).insertTableIntoReport) {
                  (window as any).insertTableIntoReport(table.id, embed?.id);
                  console.log('Table HTML inserted into report');
                  alert(`Table "${table.name}" inserted into report!`);
                } else {
                  console.error('insertTableIntoReport function not found');
                  alert('Error: Editor not ready. Please try again.');
                }
              } else {
                alert('No tables available. Create data in spreadsheet first.');
              }
            },
            variant: 'secondary',
            disabled: availableTables.length === 0,
          },
          {
            id: 'insert-chart',
            icon: <BarChart3 size={16} />,
            label: 'Insert Chart',
            description: `${availableCharts.length} chart${availableCharts.length !== 1 ? 's' : ''} available`,
            action: () => {
              if (availableCharts.length === 0) {
                alert('No charts available. Create a chart in the spreadsheet first.');
                return;
              }

              let inserted = 0;
              availableCharts.forEach((chart) => {
                const embed = embedChart(chart.id);
                console.log('Chart embed link created:', embed?.id);

                if ((window as any).insertChartIntoReport) {
                  (window as any).insertChartIntoReport(chart.id, embed?.id);
                  inserted++;
                }
              });

              if (inserted > 0) {
                alert(`Inserted ${inserted} chart${inserted > 1 ? 's' : ''} into report!`);
              } else {
                alert('Error: Editor not ready. Please try again.');
              }
            },
            variant: 'secondary',
            disabled: availableCharts.length === 0,
          },
          {
            id: 'generate-presentation',
            icon: <PresentationIcon size={16} />,
            label: 'Generate Slides',
            description: 'Create presentation from report',
            action: () => {
              const charts = getAllCharts();
              alert(`Generate Presentation\n\nThis will create:\n- Title slide\n- ${charts.length} chart slide${charts.length !== 1 ? 's' : ''}\n- Summary slide\n\nComing soon!`);
            },
            variant: 'primary',
          },
        ];

      case 'presentation':
        return [
          {
            id: 'refresh-slide',
            icon: <RefreshCw size={16} />,
            label: 'Refresh Slides',
            description: 'Update with latest chart data',
            action: () => {
              alert('Slide refresh: Coming soon!');
            },
            variant: 'warning',
          },
          {
            id: 'add-slide',
            icon: <Plus size={16} />,
            label: 'Add New Slide',
            description: 'Insert slide with report content',
            action: () => {
              alert('Add slide: Coming soon!');
            },
            variant: 'secondary',
          },
        ];

      default:
        return [];
    }
  };

  const actions = getContextActions();

  const getSuggestions = (): string[] => {
    if (!activeDoc) return [];

    const tables = getAllTables();
    const charts = getAllCharts();

    switch (activeDoc.type) {
      case 'spreadsheet':
        return [
          tables.length === 0 ? 'Start by adding data to cells' : 'Add column headers for clarity',
          charts.length === 0 ? 'Create a chart to visualize your data' : 'Export chart to report',
          'Use formulas for calculations',
        ];
      case 'report':
        return [
          outdatedCount > 0 ? `${outdatedCount} item${outdatedCount > 1 ? 's' : ''} need${outdatedCount === 1 ? 's' : ''} refresh` : 'All content is current',
          charts.length > 0 ? 'Add interpretation for charts' : 'Insert charts from spreadsheet',
          'Include data source attribution',
        ];
      case 'presentation':
        return [
          'Keep text concise on slides',
          'Add speaker notes for context',
          'Use consistent theme throughout',
        ];
      default:
        return [];
    }
  };

  const suggestions = getSuggestions();

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'current':
        return <CheckCircle2 size={14} className="text-green-500" />;
      case 'outdated':
        return <AlertCircle size={14} className="text-yellow-500" />;
      case 'empty':
      case 'not-generated':
        return <XCircle size={14} className="text-gray-400" />;
      default:
        return null;
    }
  };

  const getStatusLabel = (status: string, type: 'spreadsheet' | 'report' | 'presentation') => {
    switch (status) {
      case 'current':
        return 'Up to date';
      case 'outdated':
        if (type === 'report') {
          return `${outdatedCount} update${outdatedCount !== 1 ? 's' : ''} needed`;
        }
        return 'Needs update';
      case 'empty':
        return 'Empty';
      case 'not-generated':
        return 'Not created';
      default:
        return status;
    }
  };

  if (!isOpen) {
    return (
      <div className="right-panel-collapsed">
        <button onClick={onToggle} className="right-panel-toggle" title="Open Actions Panel">
          <ChevronRight size={20} />
          {outdatedCount > 0 && <span className="notification-badge">{outdatedCount}</span>}
        </button>
      </div>
    );
  }

  return (
    <div className="right-panel">
      <div className="right-panel-header">
        <div className="right-panel-title">
          <Zap size={18} className="text-purple-500" />
          <span>Actions & Health</span>
          {outdatedCount > 0 && <span className="badge-count">{outdatedCount}</span>}
        </div>
        <button onClick={onToggle} className="right-panel-close-btn" title="Collapse panel">
          <ChevronLeft size={18} />
        </button>
      </div>

      <div className="right-panel-content">
        {actions.length > 0 && (
          <div className="right-panel-section">
            <div className="section-header">
              <Sparkles size={16} />
              <span>Quick Actions</span>
            </div>

            <div className="actions-grid">
              {actions.map((action) => (
                <button
                  key={action.id}
                  onClick={action.action}
                  disabled={action.disabled}
                  className={`action-card action-${action.variant}`}
                >
                  <div className="action-icon">{action.icon}</div>
                  <div className="action-content">
                    <div className="action-label">{action.label}</div>
                    <div className="action-description">{action.description}</div>
                  </div>
                </button>
              ))}
            </div>

            {activeDoc?.type === 'report' && (
              <label className="mt-3 flex items-center gap-2 text-sm text-gray-600 select-none">
                <input
                  type="checkbox"
                  checked={autoRefreshReportEmbeds}
                  onChange={(e) => setAutoRefreshReportEmbeds(e.target.checked)}
                />
                Auto-refresh embedded tables
              </label>
            )}
          </div>
        )}

        <div className="right-panel-section">
          <div className="section-header">
            <CheckCircle2 size={16} />
            <span>Document Health</span>
          </div>

          <div className="health-items">
            <div className="health-item">
              <div className="health-label">
                <FileSpreadsheet size={14} />
                <span>Spreadsheet</span>
              </div>
              <div className="health-status">
                {getStatusIcon(health.spreadsheet)}
                <span className="health-status-text">{getStatusLabel(health.spreadsheet, 'spreadsheet')}</span>
              </div>
            </div>

            <div className="health-item">
              <div className="health-label">
                <FileText size={14} />
                <span>Report</span>
              </div>
              <div className="health-status">
                {getStatusIcon(health.report)}
                <span className="health-status-text">{getStatusLabel(health.report, 'report')}</span>
              </div>
            </div>

            <div className="health-item">
              <div className="health-label">
                <PresentationIcon size={14} />
                <span>Presentation</span>
              </div>
              <div className="health-status">
                {getStatusIcon(health.presentation)}
                <span className="health-status-text">{getStatusLabel(health.presentation, 'presentation')}</span>
              </div>
            </div>
          </div>

          {outdatedCount > 0 && (
            <button
              className="sync-all-btn"
              onClick={() => {
                refreshAll();
                (window as any).refreshReportEmbeds?.();
                alert(`Synced ${outdatedCount} item${outdatedCount > 1 ? 's' : ''}!`);
              }}
            >
              <RefreshCw size={14} />
              Sync {outdatedCount} Outdated Item{outdatedCount !== 1 ? 's' : ''}
            </button>
          )}
        </div>

        {outdatedItems.length > 0 && (
          <div className="right-panel-section">
            <div className="section-header">
              <AlertCircle size={16} />
              <span>Needs Update</span>
            </div>

            <div className="outdated-items-list">
              {outdatedItems.map((item) => (
                <div key={item.embedId} className="outdated-item">
                  <div className="outdated-item-info">
                    <span className="outdated-item-type">{item.message}</span>
                    <span className="outdated-item-detail">
                      {item.versionDiff} version{item.versionDiff !== 1 ? 's' : ''} behind
                    </span>
                  </div>
                  <button
                    onClick={() => {
                      refreshItem(item.embedId);
                      (window as any).refreshReportEmbeds?.();
                      alert('Item refreshed!');
                    }}
                    className="refresh-item-btn"
                  >
                    <RefreshCw size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {suggestions.length > 0 && (
          <div className="right-panel-section">
            <div className="section-header">
              <Lightbulb size={16} />
              <span>Suggestions</span>
            </div>

            <div className="suggestions-list">
              {suggestions.map((suggestion, idx) => (
                <div key={idx} className="suggestion-item">
                  <div className="suggestion-dot" />
                  <span>{suggestion}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="right-panel-section">
          <div className="section-header">
            <Settings size={16} />
            <span>Data Stats</span>
          </div>

          <div className="stats-grid">
            <div className="stat-item">
              <span className="stat-value">{getAllTables().length}</span>
              <span className="stat-label">Tables</span>
            </div>
            <div className="stat-item">
              <span className="stat-value">{getAllCharts().length}</span>
              <span className="stat-label">Charts</span>
            </div>
            <div className="stat-item">
              <span className="stat-value">{outdatedCount}</span>
              <span className="stat-label">Outdated</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
