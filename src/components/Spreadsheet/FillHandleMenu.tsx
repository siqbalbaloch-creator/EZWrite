import React, { useEffect, useMemo, useState } from 'react';
import { useSpreadsheetStore, parseCellId } from '../../stores/spreadsheetStore';
import { shiftA1Formula } from '../../utils/spreadsheetFormula';
import './FillHandleMenu.css';

interface FillHandleMenuProps {
  onCellChange?: (row: number, col: number, value: any) => void;
}

export const FillHandleMenu: React.FC<FillHandleMenuProps> = ({ onCellChange }) => {
  const { fillMenu, setFillMenu, getCell, setCellFormula, setCellValue } = useSpreadsheetStore();
  const [position, setPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const anchorEl = useMemo(() => {
    if (!fillMenu?.anchorCellId) return null;
    return document.querySelector<HTMLElement>(`[data-cell-id="${fillMenu.anchorCellId}"]`);
  }, [fillMenu?.anchorCellId]);

  useEffect(() => {
    if (!fillMenu || !anchorEl) return;

    const updatePos = () => {
      const rect = anchorEl.getBoundingClientRect();
      setPosition({
        x: Math.min(window.innerWidth - 180, rect.right + 8),
        y: Math.min(window.innerHeight - 80, rect.bottom - 40),
      });
    };

    updatePos();
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [fillMenu, anchorEl]);

  useEffect(() => {
    if (!fillMenu) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('.qs-fill-menu')) return;
      setFillMenu(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [fillMenu, setFillMenu]);

  if (!fillMenu) return null;

  const applyValues = () => {
    fillMenu.filledCellIds.forEach((id) => {
      const cell = getCell(id);
      const value = cell?.value ?? '';
      setCellValue(id, value as any);
      const { row, col } = parseCellId(id);
      onCellChange?.(row, col, value);
    });
    setFillMenu(null);
  };

  const applyFormulas = () => {
    const sourceFormula = fillMenu.sourceFormula;
    if (!sourceFormula) return;

    const src = parseCellId(fillMenu.sourceCellId);
    fillMenu.filledCellIds.forEach((id) => {
      const pos = parseCellId(id);
      const shifted = shiftA1Formula(sourceFormula, pos.row - src.row, pos.col - src.col);
      setCellFormula(id, shifted);
      onCellChange?.(pos.row, pos.col, shifted);
    });
    setFillMenu(null);
  };

  const canCopyFormula = !!fillMenu.sourceFormula;

  return (
    <div
      className="qs-fill-menu"
      style={{
        position: 'fixed',
        left: position.x,
        top: position.y,
        zIndex: 10000,
      }}
    >
      <button
        type="button"
        className="qs-fill-menu-item"
        disabled={!canCopyFormula}
        onClick={applyFormulas}
        title={canCopyFormula ? 'Copy formula' : 'No formula to copy'}
      >
        Copy formula
      </button>
      <button type="button" className="qs-fill-menu-item" onClick={applyValues}>
        Copy values
      </button>
    </div>
  );
};
