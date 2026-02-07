// SpreadsheetCell.tsx - DataStore-backed cell renderer (schema/rowData first)
import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getCellId } from '../../stores/spreadsheetStore';
import { useIsolatedSpreadsheetStore } from '../../canvas/SpreadsheetStoreProvider';

interface SpreadsheetCellProps {
  rowId: string;
  colId: string;
  width: number;
  height: number;
  value: any;
  onChange: (value: any) => void;
  isSelected: boolean;
  isActive: boolean;
  warnings?: string[];
  shouldEdit?: boolean;
  editInitialValue?: string;
  onEditingStarted?: () => void;
  onFormulaCommit?: () => void;
  isFormulaTarget?: boolean;
  formulaRangeText?: string | null;
  rawFormulaString?: string | null;
  isFormulaMode?: boolean;
  onFormulaInputChange?: (value: string) => void;
  onCommitNavigate?: (nextRow: number, nextCol: number) => void;
  onFormulaCancel?: () => void;
  onFillHandleMouseDown?: (rowIndex: number, colIndex: number) => void;
  showFillHandle?: boolean;
  onPasteRange?: (rowIndex: number, colIndex: number, text: string) => void;
  rowIndex?: number;
  colIndex?: number;
  definedColumnCount: number;
  isMergedHidden?: boolean;
  isMergeAnchor?: boolean;
  isHeaderRow?: boolean;
  mergedWidth?: number;
  mergedHeight?: number;
  isLocked?: boolean;
}

export const SpreadsheetCell = memo<SpreadsheetCellProps>(
  ({
    rowId,
    colId,
    width,
    height,
    value,
    onChange,
    isSelected,
    isActive,
    warnings,
    shouldEdit,
    editInitialValue,
    onEditingStarted,
    onFormulaCommit,
    isFormulaTarget = false,
    formulaRangeText = null,
    rawFormulaString = null,
    isFormulaMode = false,
    onFormulaInputChange,
    onCommitNavigate,
    onFormulaCancel,
    onFillHandleMouseDown,
    showFillHandle = false,
    onPasteRange,
    rowIndex = 0,
    colIndex = 0,
    definedColumnCount = 0,
    isMergedHidden = false,
    isMergeAnchor = false,
    isHeaderRow = false,
    mergedWidth,
    mergedHeight,
    isLocked = false,
  }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [editValue, setEditValue] = useState(value ?? '');
    const [settling, setSettling] = useState(false);
    const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
    const displayRef = useRef<HTMLDivElement>(null);
    const settleTimerRef = useRef<number | null>(null);
    const seededEditRef = useRef(false);
    const lastSyncedValueRef = useRef<any>(undefined);
    const lastSyncedFormulaRef = useRef<string | null>(null);
    const blockStore = useIsolatedSpreadsheetStore();
    const setCellValue = blockStore((s) => s.setCellValue);
    const setCellFormula = blockStore((s) => s.setCellFormula);
    const cellId = getCellId(rowIndex, colIndex);
    const storeFormula = blockStore((s) => s.cells.get(cellId)?.formula);
    const storeValue = blockStore((s) => s.cells.get(cellId)?.value);
    const cellFormat = blockStore((s) => s.cellFormats.get(cellId));
    const setRowHeight = blockStore((s) => s.setRowHeight);
    const rowHeight = blockStore((s) => s.rowHeights.get(rowIndex) ?? 32);
    const isReadOnly = Boolean(isLocked);
    const isFormulaValue = typeof value === 'string' && value.trim().startsWith('=');
    const displayValue = storeFormula
      ? storeValue ?? value
      : isFormulaValue
        ? storeValue ?? value
        : value;

    const formatNumber = (rawValue: string | number) => {
      const format = cellFormat?.numberFormat;
      if (!format || format.type === 'general') {
        if (typeof rawValue === 'number') {
          if (Number.isInteger(rawValue)) return rawValue;
          return rawValue.toFixed(2);
        }
        return rawValue;
      }

      const numValue =
        typeof rawValue === 'number'
          ? rawValue
          : typeof rawValue === 'string' && rawValue.trim() !== '' && !Number.isNaN(Number(rawValue))
            ? Number(rawValue)
            : null;

      if (numValue === null || Number.isNaN(numValue)) return rawValue;

      switch (format.type) {
        case 'integer':
          return numValue.toFixed(0);
        case 'decimal':
          return numValue.toFixed(format.decimals ?? 2);
        case 'percent':
          return `${(numValue * 100).toFixed(format.decimals ?? 0)}%`;
        case 'currency': {
          const safeDecimals = format.decimals ?? 2;
          return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD',
            minimumFractionDigits: safeDecimals,
            maximumFractionDigits: safeDecimals,
          }).format(numValue);
        }
        default:
          return rawValue;
      }
    };

    const formattedValue =
      displayValue === null || displayValue === undefined
        ? ''
        : formatNumber(displayValue as string | number);

    useEffect(() => {
      if (!isEditing) {
        setEditValue(storeFormula ?? value ?? '');
      }
    }, [value, isEditing, storeFormula]);

    useEffect(() => {
      if (isEditing) return;
      const normalized = value ?? '';
      if (isFormulaValue) {
        if (lastSyncedFormulaRef.current === normalized || storeFormula === normalized) return;
        lastSyncedFormulaRef.current = normalized;
        lastSyncedValueRef.current = undefined;
        setCellFormula(cellId, normalized);
        return;
      }
      const isEmpty = normalized === '' || normalized === null || normalized === undefined;
      if (storeFormula && isEmpty) return;
      const hasStoreValue = storeValue !== undefined || !!storeFormula;
      if (isEmpty && !hasStoreValue) return;
      if (lastSyncedValueRef.current === normalized && storeValue === normalized) return;
      lastSyncedValueRef.current = normalized;
      lastSyncedFormulaRef.current = null;
      setCellValue(cellId, normalized);
    }, [cellId, isEditing, isFormulaValue, setCellFormula, setCellValue, storeFormula, storeValue, value]);

    useEffect(() => {
      if (isReadOnly) {
        if (isEditing) {
          setIsEditing(false);
        }
        return;
      }
      if (shouldEdit && !isEditing) {
        if (editInitialValue !== undefined) {
          setEditValue(editInitialValue);
          seededEditRef.current = true;
        } else {
          setEditValue(storeFormula ?? value ?? '');
          seededEditRef.current = false;
        }
        setIsEditing(true);
        onEditingStarted?.();
      }
    }, [shouldEdit, isEditing, editInitialValue, onEditingStarted, storeFormula, value, isReadOnly]);

    useLayoutEffect(() => {
      if (!isEditing || !inputRef.current) return;
      const input = inputRef.current;
      input.focus();
      if (seededEditRef.current && typeof input.setSelectionRange === 'function') {
        const end = input.value.length;
        input.setSelectionRange(end, end);
      } else {
        (input as any).select?.();
      }
      seededEditRef.current = false;
    }, [isEditing]);

    useEffect(() => {
      if (!isEditing || !isFormulaMode || !isFormulaTarget) return;
      if (rawFormulaString == null) return;
      if (rawFormulaString === '' && editValue.startsWith('=')) return;
      if (rawFormulaString !== editValue) {
        setEditValue(rawFormulaString);
      }
    }, [editValue, isEditing, isFormulaMode, isFormulaTarget, rawFormulaString]);

    const commit = useCallback(() => {
      if (isReadOnly) {
        setIsEditing(false);
        setEditValue(storeFormula ?? value ?? '');
        return;
      }
      setIsEditing(false);
      onChange(editValue === '' ? '' : editValue);
      if (isFormulaTarget) {
        onFormulaCommit?.();
      }
      if (settleTimerRef.current) {
        window.clearTimeout(settleTimerRef.current);
      }
      setSettling(true);
      settleTimerRef.current = window.setTimeout(() => {
        setSettling(false);
        settleTimerRef.current = null;
      }, 140);
    }, [editValue, isFormulaTarget, onChange, onFormulaCommit, isReadOnly, storeFormula, value]);

    const handleBlur = useCallback(() => {
      if (isFormulaTarget && isFormulaMode) {
        requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
        return;
      }
      commit();
    }, [commit, isFormulaMode, isFormulaTarget]);

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          setIsEditing(false);
          setEditValue(storeFormula ?? value ?? '');
          onFormulaCancel?.();
          return;
        }
        if (isFormulaMode && isFormulaTarget) {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            commit();
          }
          return;
        }

        const arrowKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
        if (!isFormulaMode && !isFormulaTarget && arrowKeys.includes(e.key)) {
          e.preventDefault();
          e.stopPropagation();
          let nextRow = rowIndex;
          let nextCol = colIndex;
          switch (e.key) {
            case 'ArrowUp':
              nextRow = rowIndex - 1;
              break;
            case 'ArrowDown':
              nextRow = rowIndex + 1;
              break;
            case 'ArrowLeft':
              nextCol = colIndex - 1;
              break;
            case 'ArrowRight':
              nextCol = colIndex + 1;
              break;
          }
          commit();
          onCommitNavigate?.(nextRow, nextCol);
          return;
        }

        const isNavKey = ['Enter', 'Tab'].includes(e.key);
        if (!isNavKey) return;
        e.preventDefault();
        e.stopPropagation();

        let nextRow = rowIndex;
        let nextCol = colIndex;
        if (e.key === 'Enter') {
          if (e.shiftKey) {
            nextRow = rowIndex - 1;
          } else if (definedColumnCount > 0 && colIndex >= definedColumnCount - 1) {
            nextRow = rowIndex + 1;
            nextCol = 0;
          } else {
            nextRow = rowIndex + 1;
          }
        } else if (e.key === 'Tab') {
          if (e.shiftKey) {
            if (colIndex <= 0) {
              nextRow = rowIndex - 1;
              nextCol = Math.max(definedColumnCount - 1, 0);
            } else {
              nextCol = colIndex - 1;
            }
          } else if (definedColumnCount > 0 && colIndex >= definedColumnCount - 1) {
            nextRow = rowIndex + 1;
            nextCol = 0;
          } else {
            nextCol = colIndex + 1;
          }
        }
        commit();
        onCommitNavigate?.(nextRow, nextCol);
      },
      [
        colIndex,
        commit,
        definedColumnCount,
        isFormulaMode,
        isFormulaTarget,
        onCommitNavigate,
        onFormulaCancel,
        rowIndex,
        storeFormula,
        value,
      ],
    );

    const handlePaste = useCallback(
      (e: React.ClipboardEvent) => {
        if (isReadOnly) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (!onPasteRange) return;
        const text = e.clipboardData.getData('text');
        if (!text) return;
        e.preventDefault();
        setIsEditing(false);
        onPasteRange(rowIndex, colIndex, text);
      },
      [colIndex, onPasteRange, rowIndex, isReadOnly],
    );

    useEffect(() => {
      return () => {
        if (settleTimerRef.current) {
          window.clearTimeout(settleTimerRef.current);
        }
      };
    }, []);

    const hasWarnings = !!(warnings && warnings.length > 0);
    const warningText = warnings?.join('\n') ?? '';

    const baseZ = isActive ? 20 : isSelected ? 15 : 10;
    const cellStyle: React.CSSProperties = {
      width,
      height,
      minWidth: width,
      minHeight: height,
      boxSizing: 'border-box',
      position: 'relative',
      cursor: isReadOnly ? 'default' : isEditing ? 'text' : 'cell',
      userSelect: isReadOnly ? 'text' : isEditing ? 'text' : 'none',
      overflow: 'visible',
      zIndex: isMergeAnchor ? Math.max(baseZ, 18) : baseZ,
      backgroundColor: cellFormat?.backgroundColor,
      visibility: isMergedHidden ? 'hidden' : 'visible',
      pointerEvents: isMergedHidden ? 'none' : undefined,
    };

    const effectiveAlign = isMergeAnchor ? 'center' : cellFormat?.align;
    const effectiveVerticalAlign = isMergeAnchor ? 'middle' : cellFormat?.verticalAlign;
    const displayStyle: React.CSSProperties = {
      fontWeight: cellFormat?.bold ? 700 : undefined,
      fontStyle: cellFormat?.italic ? 'italic' : undefined,
      textDecoration: cellFormat?.underline ? 'underline' : undefined,
      color: cellFormat?.color,
      fontSize: cellFormat?.fontSize,
      textAlign: effectiveAlign ?? 'left',
      justifyContent:
        effectiveAlign === 'center' ? 'center' : effectiveAlign === 'right' ? 'flex-end' : 'flex-start',
      alignItems:
        effectiveVerticalAlign === 'top'
          ? 'flex-start'
          : effectiveVerticalAlign === 'bottom'
            ? 'flex-end'
            : 'center',
      whiteSpace: cellFormat?.wrap ? 'normal' : 'nowrap',
      wordBreak: cellFormat?.wrap ? 'break-word' : 'normal',
    };

    useLayoutEffect(() => {
      if (isEditing || !cellFormat?.wrap || isMergedHidden || isReadOnly) return;
      const el = displayRef.current;
      if (!el) return;
      const needed = Math.ceil(el.scrollHeight);
      const currentTotal = isMergeAnchor && mergedHeight ? mergedHeight : rowHeight;
      if (needed <= currentTotal + 1) return;

      const maxRowHeight = 260;
      if (isMergeAnchor && mergedHeight) {
        const next = Math.min(maxRowHeight, rowHeight + (needed - currentTotal));
        if (next > rowHeight + 1) {
          setRowHeight(rowIndex, next);
        }
        return;
      }

      const nextHeight = Math.min(maxRowHeight, needed);
      if (nextHeight > rowHeight + 1) {
        setRowHeight(rowIndex, nextHeight);
      }
    }, [cellFormat?.wrap, formattedValue, height, isEditing, isMergedHidden, isMergeAnchor, mergedHeight, rowHeight, rowIndex, setRowHeight, isReadOnly]);

    return (
      <div
        className={`spreadsheet-cell${isSelected ? ' is-selected' : ''}${isActive ? ' is-active' : ''}${isEditing ? ' is-editing' : ''}${settling ? ' is-settling' : ''}${hasWarnings ? ' has-warning' : ''}${isMergeAnchor ? ' is-merge-anchor' : ''}${isMergedHidden ? ' is-merge-hidden' : ''}${isHeaderRow ? ' is-header-row' : ''}`}
        data-cell-id={`${rowId}:${colId}`}
        style={cellStyle}
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
        }}
        onDoubleClick={() => {
          if (isReadOnly) return;
          setIsEditing(true);
        }}
        onPaste={handlePaste}
      >
        <div className={`cell-warning${warningText ? ' is-visible' : ''}`} aria-hidden={!warningText}>
          <span className="cell-warning-dot" />
          <span className="cell-warning-tooltip" role="tooltip">
            {warningText}
          </span>
        </div>
        {isEditing ? (
          <input
            ref={inputRef as any}
            value={editValue}
            onChange={(e) => {
              const next = e.target.value;
              setEditValue(next);
              if (isFormulaTarget || next.startsWith('=')) {
                onFormulaInputChange?.(next);
              }
            }}
            onKeyDown={handleKeyDown}
            onBlur={handleBlur}
            className="spreadsheet-cell-input"
          />
        ) : (
          <>
            {isMergeAnchor && mergedWidth && mergedHeight ? (
              <div
                className="spreadsheet-merge-overlay"
                style={{ width: mergedWidth, height: mergedHeight }}
              >
                <div
                  ref={displayRef}
                  title={formattedValue === null || formattedValue === undefined ? '' : String(formattedValue)}
                  className={`spreadsheet-cell-display${cellFormat?.wrap ? ' cell--wrapped' : ''}`}
                  style={displayStyle}
                >
                  {formattedValue}
                </div>
              </div>
            ) : (
              <div
                ref={displayRef}
                title={formattedValue === null || formattedValue === undefined ? '' : String(formattedValue)}
                className={`spreadsheet-cell-display${cellFormat?.wrap ? ' cell--wrapped' : ''}`}
                style={displayStyle}
              >
                {formattedValue}
              </div>
            )}
          </>
        )}
        {showFillHandle && !isEditing && !isReadOnly ? (
          <div
            className="spreadsheet-fill-handle"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onFillHandleMouseDown?.(rowIndex, colIndex);
            }}
          />
        ) : null}
      </div>
    );
  },
  (prev, next) =>
    prev.value === next.value &&
    prev.width === next.width &&
    prev.height === next.height &&
    prev.isSelected === next.isSelected &&
    prev.isActive === next.isActive &&
    prev.shouldEdit === next.shouldEdit &&
    prev.editInitialValue === next.editInitialValue &&
    prev.isFormulaTarget === next.isFormulaTarget &&
    prev.formulaRangeText === next.formulaRangeText &&
    prev.rawFormulaString === next.rawFormulaString &&
    prev.isFormulaMode === next.isFormulaMode &&
    prev.isMergedHidden === next.isMergedHidden &&
    prev.isMergeAnchor === next.isMergeAnchor &&
    prev.isHeaderRow === next.isHeaderRow &&
    prev.mergedWidth === next.mergedWidth &&
    prev.mergedHeight === next.mergedHeight &&
    prev.isLocked === next.isLocked &&
    prev.onCommitNavigate === next.onCommitNavigate &&
    prev.onFormulaCancel === next.onFormulaCancel,
);

SpreadsheetCell.displayName = 'SpreadsheetCell';

