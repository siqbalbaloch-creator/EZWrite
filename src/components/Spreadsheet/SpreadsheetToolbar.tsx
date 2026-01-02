// SpreadsheetToolbar.tsx - Professional with extensive color options

import React, { useState } from 'react';
import { useSpreadsheetStore } from '../../stores/spreadsheetStore';
import {
  Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight,
  DollarSign, Percent, Hash, Type, Palette, ChevronDown
} from 'lucide-react';

const POPULAR_COLORS = [
  '#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF',
  '#FFFF00', '#FF00FF', '#00FFFF', '#FFA500', '#800080',
  '#008000', '#808080', '#C0C0C0', '#800000', '#808000',
  '#008080', '#000080', '#FF6B6B', '#4ECDC4', '#45B7D1',
  '#FFA07A', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E2',
  '#F8B500', '#6C5CE7', '#00B894', '#FD79A8', '#FDCB6E'
];

export const SpreadsheetToolbar: React.FC = () => {
  const { selectedCells, setCellStyle } = useSpreadsheetStore();
  const [showTextColorPicker, setShowTextColorPicker] = useState(false);
  const [showBgColorPicker, setShowBgColorPicker] = useState(false);
  const [showBorderColorPicker, setShowBorderColorPicker] = useState(false);
  
  const hasSelection = selectedCells.size > 0;
  
  const applyStyleToSelected = (style: any) => {
    if (!hasSelection) return;
    selectedCells.forEach(cellId => {
      setCellStyle(cellId, style);
    });
  };
  
  const ColorPicker = ({ 
    show, 
    onClose, 
    onSelect, 
    title 
  }: { 
    show: boolean; 
    onClose: () => void; 
    onSelect: (color: string) => void;
    title: string;
  }) => {
    if (!show) return null;
    
    return (
      <div style={{
        position: 'absolute',
        top: '100%',
        left: 0,
        marginTop: '4px',
        background: 'white',
        border: '1px solid #e5e7eb',
        borderRadius: '8px',
        padding: '12px',
        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
        zIndex: 1000,
        width: '240px',
      }}>
        <div style={{ 
          fontSize: '12px', 
          fontWeight: 600, 
          marginBottom: '8px',
          color: '#374151'
        }}>
          {title}
        </div>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(6, 1fr)',
          gap: '6px',
        }}>
          {POPULAR_COLORS.map(color => (
            <button
              key={color}
              onClick={() => {
                onSelect(color);
                onClose();
              }}
              style={{
                width: '32px',
                height: '32px',
                backgroundColor: color,
                border: '2px solid #e5e7eb',
                borderRadius: '4px',
                cursor: 'pointer',
                transition: 'transform 0.1s',
              }}
              onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.1)'}
              onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
              title={color}
            />
          ))}
        </div>
        <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid #e5e7eb' }}>
          <input
            type="color"
            onChange={(e) => {
              onSelect(e.target.value);
              onClose();
            }}
            style={{ width: '100%', height: '32px', cursor: 'pointer' }}
          />
        </div>
      </div>
    );
  };
  
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      padding: '10px 16px',
      borderBottom: '2px solid #e5e7eb',
      backgroundColor: '#fafafa',
      flexWrap: 'wrap',
    }}>
      {/* Text formatting */}
      <div style={{ display: 'flex', gap: '2px' }}>
        <button
          onClick={() => applyStyleToSelected({ bold: true })}
          disabled={!hasSelection}
          title="Bold (Ctrl+B)"
          style={{
            padding: '8px 10px',
            border: '1px solid #d1d5db',
            background: hasSelection ? 'white' : '#f3f4f6',
            borderRadius: '6px',
            cursor: hasSelection ? 'pointer' : 'not-allowed',
            display: 'flex',
            alignItems: 'center',
            opacity: hasSelection ? 1 : 0.5,
            transition: 'all 0.15s',
          }}
          onMouseEnter={(e) => hasSelection && (e.currentTarget.style.background = '#f3f4f6')}
          onMouseLeave={(e) => hasSelection && (e.currentTarget.style.background = 'white')}
        >
          <Bold size={18} />
        </button>
        <button
          onClick={() => applyStyleToSelected({ italic: true })}
          disabled={!hasSelection}
          title="Italic (Ctrl+I)"
          style={{
            padding: '8px 10px',
            border: '1px solid #d1d5db',
            background: hasSelection ? 'white' : '#f3f4f6',
            borderRadius: '6px',
            cursor: hasSelection ? 'pointer' : 'not-allowed',
            display: 'flex',
            alignItems: 'center',
            opacity: hasSelection ? 1 : 0.5,
            transition: 'all 0.15s',
          }}
          onMouseEnter={(e) => hasSelection && (e.currentTarget.style.background = '#f3f4f6')}
          onMouseLeave={(e) => hasSelection && (e.currentTarget.style.background = 'white')}
        >
          <Italic size={18} />
        </button>
        <button
          onClick={() => applyStyleToSelected({ underline: true })}
          disabled={!hasSelection}
          title="Underline (Ctrl+U)"
          style={{
            padding: '8px 10px',
            border: '1px solid #d1d5db',
            background: hasSelection ? 'white' : '#f3f4f6',
            borderRadius: '6px',
            cursor: hasSelection ? 'pointer' : 'not-allowed',
            display: 'flex',
            alignItems: 'center',
            opacity: hasSelection ? 1 : 0.5,
            transition: 'all 0.15s',
          }}
          onMouseEnter={(e) => hasSelection && (e.currentTarget.style.background = '#f3f4f6')}
          onMouseLeave={(e) => hasSelection && (e.currentTarget.style.background = 'white')}
        >
          <Underline size={18} />
        </button>
      </div>
      
      <div style={{ width: '1px', height: '24px', background: '#d1d5db' }} />
      
      {/* Alignment */}
      <div style={{ display: 'flex', gap: '2px' }}>
        <button
          onClick={() => applyStyleToSelected({ align: 'left' })}
          disabled={!hasSelection}
          title="Align Left"
          style={{
            padding: '8px 10px',
            border: '1px solid #d1d5db',
            background: hasSelection ? 'white' : '#f3f4f6',
            borderRadius: '6px',
            cursor: hasSelection ? 'pointer' : 'not-allowed',
            display: 'flex',
            alignItems: 'center',
            opacity: hasSelection ? 1 : 0.5,
          }}
        >
          <AlignLeft size={18} />
        </button>
        <button
          onClick={() => applyStyleToSelected({ align: 'center' })}
          disabled={!hasSelection}
          title="Align Center"
          style={{
            padding: '8px 10px',
            border: '1px solid #d1d5db',
            background: hasSelection ? 'white' : '#f3f4f6',
            borderRadius: '6px',
            cursor: hasSelection ? 'pointer' : 'not-allowed',
            display: 'flex',
            alignItems: 'center',
            opacity: hasSelection ? 1 : 0.5,
          }}
        >
          <AlignCenter size={18} />
        </button>
        <button
          onClick={() => applyStyleToSelected({ align: 'right' })}
          disabled={!hasSelection}
          title="Align Right"
          style={{
            padding: '8px 10px',
            border: '1px solid #d1d5db',
            background: hasSelection ? 'white' : '#f3f4f6',
            borderRadius: '6px',
            cursor: hasSelection ? 'pointer' : 'not-allowed',
            display: 'flex',
            alignItems: 'center',
            opacity: hasSelection ? 1 : 0.5,
          }}
        >
          <AlignRight size={18} />
        </button>
      </div>
      
      <div style={{ width: '1px', height: '24px', background: '#d1d5db' }} />
      
      {/* Number formatting */}
      <div style={{ display: 'flex', gap: '2px' }}>
        <button
          onClick={() => applyStyleToSelected({ numberFormat: { type: 'currency', decimals: 2 } })}
          disabled={!hasSelection}
          title="Currency"
          style={{
            padding: '8px 10px',
            border: '1px solid #d1d5db',
            background: hasSelection ? 'white' : '#f3f4f6',
            borderRadius: '6px',
            cursor: hasSelection ? 'pointer' : 'not-allowed',
            display: 'flex',
            alignItems: 'center',
            opacity: hasSelection ? 1 : 0.5,
          }}
        >
          <DollarSign size={18} />
        </button>
        <button
          onClick={() => applyStyleToSelected({ numberFormat: { type: 'percent', decimals: 0 } })}
          disabled={!hasSelection}
          title="Percent"
          style={{
            padding: '8px 10px',
            border: '1px solid #d1d5db',
            background: hasSelection ? 'white' : '#f3f4f6',
            borderRadius: '6px',
            cursor: hasSelection ? 'pointer' : 'not-allowed',
            display: 'flex',
            alignItems: 'center',
            opacity: hasSelection ? 1 : 0.5,
          }}
        >
          <Percent size={18} />
        </button>
        <button
          onClick={() => applyStyleToSelected({ numberFormat: { type: 'decimal', decimals: 2 } })}
          disabled={!hasSelection}
          title="Number"
          style={{
            padding: '8px 10px',
            border: '1px solid #d1d5db',
            background: hasSelection ? 'white' : '#f3f4f6',
            borderRadius: '6px',
            cursor: hasSelection ? 'pointer' : 'not-allowed',
            display: 'flex',
            alignItems: 'center',
            opacity: hasSelection ? 1 : 0.5,
          }}
        >
          <Hash size={18} />
        </button>
      </div>
      
      <div style={{ width: '1px', height: '24px', background: '#d1d5db' }} />
      
      {/* Colors */}
      <div style={{ display: 'flex', gap: '2px', position: 'relative' }}>
        <button
          onClick={() => setShowTextColorPicker(!showTextColorPicker)}
          disabled={!hasSelection}
          title="Text Color"
          style={{
            padding: '8px 10px',
            border: '1px solid #d1d5db',
            background: hasSelection ? 'white' : '#f3f4f6',
            borderRadius: '6px',
            cursor: hasSelection ? 'pointer' : 'not-allowed',
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            opacity: hasSelection ? 1 : 0.5,
            position: 'relative',
          }}
        >
          <Type size={18} />
          <div style={{
            width: '16px',
            height: '3px',
            background: '#000',
            borderRadius: '2px',
          }} />
          <ChevronDown size={14} />
        </button>
        {showTextColorPicker && (
          <ColorPicker
            show={showTextColorPicker}
            onClose={() => setShowTextColorPicker(false)}
            onSelect={(color) => applyStyleToSelected({ color })}
            title="Text Color"
          />
        )}
        
        <button
          onClick={() => setShowBgColorPicker(!showBgColorPicker)}
          disabled={!hasSelection}
          title="Background Color"
          style={{
            padding: '8px 10px',
            border: '1px solid #d1d5db',
            background: hasSelection ? 'white' : '#f3f4f6',
            borderRadius: '6px',
            cursor: hasSelection ? 'pointer' : 'not-allowed',
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            opacity: hasSelection ? 1 : 0.5,
            position: 'relative',
          }}
        >
          <Palette size={18} />
          <ChevronDown size={14} />
        </button>
        {showBgColorPicker && (
          <ColorPicker
            show={showBgColorPicker}
            onClose={() => setShowBgColorPicker(false)}
            onSelect={(color) => applyStyleToSelected({ backgroundColor: color })}
            title="Background Color"
          />
        )}
      </div>
    </div>
  );
};
