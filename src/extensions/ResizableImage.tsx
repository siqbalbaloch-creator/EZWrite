import React, { useRef } from 'react';
import Image from '@tiptap/extension-image';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';

/* -----------------------------------------------------------
   React NodeView Component
----------------------------------------------------------- */
const ResizableImageComponent: React.FC<NodeViewProps> = (props) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const startResize = (
    event: React.MouseEvent<HTMLDivElement>,
    corner: 'tl' | 'tr' | 'bl' | 'br'
  ) => {
    event.preventDefault();
    event.stopPropagation();

    const wrapper = wrapperRef.current;
    const img = wrapper?.querySelector('img') as HTMLImageElement | null;
    if (!img) return;

    const startX = event.clientX;
    const startY = event.clientY;
    const startWidth = img.clientWidth;
    const startHeight = img.clientHeight;
    const aspect = startWidth / startHeight;

    const onMouseMove = (move: MouseEvent) => {
      let deltaX = move.clientX - startX;
      let deltaY = move.clientY - startY;

      // Reverse deltas depending on drag corner
      if (corner === 'tl' || corner === 'bl') deltaX = -deltaX;
      if (corner === 'tl' || corner === 'tr') deltaY = -deltaY;

      let newWidth = startWidth + deltaX;
      let newHeight = startHeight + deltaY;

      // SHIFT = keep aspect ratio
      if (move.shiftKey) {
        const scale = Math.max(newWidth / startWidth, newHeight / startHeight);
        newWidth = startWidth * scale;
        newHeight = startHeight * scale;
      }

      // Minimum size so it never disappears
      newWidth = Math.max(30, newWidth);
      newHeight = Math.max(30, newHeight);

      props.updateAttributes({
        width: `${newWidth}px`,
        height: `${newHeight}px`,
      });
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  const { src, alt, width, height } = props.node.attrs;

  return (
    <NodeViewWrapper
      ref={wrapperRef}
      className={`ez-image-wrapper ${props.selected ? 'ez-image-selected' : ''}`}
    >
      <img
        src={src}
        alt={alt || ''}
        style={{
          width: width || 'auto',
          height: height || 'auto',
        }}
      />

      {props.selected && (
        <>
          <div
            className="ez-image-handle tl"
            onMouseDown={(e) => startResize(e, 'tl')}
          />
          <div
            className="ez-image-handle tr"
            onMouseDown={(e) => startResize(e, 'tr')}
          />
          <div
            className="ez-image-handle bl"
            onMouseDown={(e) => startResize(e, 'bl')}
          />
          <div
            className="ez-image-handle br"
            onMouseDown={(e) => startResize(e, 'br')}
          />
        </>
      )}
    </NodeViewWrapper>
  );
};

/* -----------------------------------------------------------
   TipTap Extension — Always Centered Image Node
----------------------------------------------------------- */
const ResizableImage = Image.extend({
  name: 'image',

  // VERY IMPORTANT — image becomes a standalone block
  inline: false,
  group: 'block',
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        renderHTML: (attrs) =>
          attrs.width ? { width: attrs.width } : {},
      },
      height: {
        default: null,
        renderHTML: (attrs) =>
          attrs.height ? { height: attrs.height } : {},
      },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(ResizableImageComponent);
  },
});

export default ResizableImage;
