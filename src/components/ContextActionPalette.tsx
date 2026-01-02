import React, {
  forwardRef,
  type CSSProperties,
  useEffect,
  useRef,
  useState,
} from 'react';
import './ContextActionPalette.css';
import { MoreHorizontal } from 'lucide-react';

export interface ContextActionItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}

interface ContextActionPaletteProps {
  coreActions?: ContextActionItem[];
  contextActions?: ContextActionItem[];
  overflowActions?: ContextActionItem[];
  style?: CSSProperties;
  className?: string;
}

export const ContextActionPalette = forwardRef<HTMLDivElement, ContextActionPaletteProps>(
  function ContextActionPalette(
    {
      coreActions = [],
      contextActions = [],
      overflowActions = [],
      style,
      className,
    },
    ref,
  ) {
    const [isOverflowOpen, setIsOverflowOpen] = useState(false);
    const overflowMenuRef = useRef<HTMLDivElement | null>(null);
    const overflowTriggerRef = useRef<HTMLButtonElement | null>(null);

    type RenderButtonOptions = {
      buttonProps?: Partial<React.ButtonHTMLAttributes<HTMLButtonElement>>;
      buttonRef?: React.Ref<HTMLButtonElement>;
      wrapperRef?: React.Ref<HTMLSpanElement>;
      wrapperClassName?: string;
    };

    const renderButton = (
      action: ContextActionItem,
      options: RenderButtonOptions = {},
    ) => {
      const { className: extraClassName, ...restButtonProps } = options.buttonProps ?? {};
      const { onMouseDown: userMouseDown, ...restButtonPropsWithoutMouse } = restButtonProps;
      const tooltipProps = action.label ? { 'data-tooltip': action.label } : {};

      const handleMouseDown = (event: React.MouseEvent<HTMLButtonElement>) => {
        userMouseDown?.(event);
        event.preventDefault();
        event.stopPropagation();
      };

      return (
        <span
          className={`cap-btn-wrapper${options.wrapperClassName ? ` ${options.wrapperClassName}` : ''}`}
          ref={options.wrapperRef}
          key={action.id}
        >
          <button
            type="button"
            className={`cap-btn${extraClassName ? ` ${extraClassName}` : ''}`}
            aria-label={action.label}
            onClick={action.onClick}
            onMouseDown={handleMouseDown}
            disabled={action.disabled}
            {...restButtonPropsWithoutMouse}
            ref={options.buttonRef}
            {...tooltipProps}
          >
            {action.icon}
          </button>
        </span>
      );
    };

    const renderActions = (actions: ContextActionItem[]) =>
      actions.map((action) => renderButton(action));

    const primaryActions = [...coreActions, ...contextActions];

    const toggleOverflow = () => setIsOverflowOpen((state) => !state);
    const hideOverflow = () => setIsOverflowOpen(false);
    const [overflowMenuStyle, setOverflowMenuStyle] = useState<CSSProperties | null>(null);

    useEffect(() => {
      if (!isOverflowOpen) return undefined;
      const handlePointerDown = (event: PointerEvent) => {
        const target = event.target as Node | null;
        if (!target) return;
        if (
          overflowMenuRef.current?.contains(target) ||
          overflowTriggerRef.current?.contains(target)
        ) {
          return;
        }
        hideOverflow();
      };
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          hideOverflow();
        }
      };
      document.addEventListener('pointerdown', handlePointerDown, true);
      document.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('pointerdown', handlePointerDown, true);
        document.removeEventListener('keydown', handleKeyDown);
      };
    }, [isOverflowOpen]);

    useEffect(() => {
      if (!overflowActions.length) {
        hideOverflow();
      }
    }, [overflowActions.length]);

    useEffect(() => {
      if (!isOverflowOpen) {
        setOverflowMenuStyle(null);
        return undefined;
      }
      const trigger = overflowTriggerRef.current;
      if (!trigger || typeof window === 'undefined') return undefined;
      const rect = trigger.getBoundingClientRect();
      const right = Math.max(window.innerWidth - rect.right - 8, 8);
      setOverflowMenuStyle({
        position: 'fixed',
        top: rect.bottom + 6,
        right,
      });
      return undefined;
    }, [isOverflowOpen]);

    const handleOverflowItemClick = (action: ContextActionItem) => {
      if (action.disabled) return;
      action.onClick();
      hideOverflow();
    };

    const overflowTriggerElement = overflowActions.length
      ? renderButton(
          {
            id: 'context-action-overflow-toggle',
            label: 'More actions',
            icon: <MoreHorizontal size={16} aria-hidden="true" />,
            onClick: toggleOverflow,
          },
          {
            wrapperClassName: 'cap-btn-wrapper--overflow',
            buttonRef: overflowTriggerRef,
            buttonProps: {
              className: 'cap-btn--overflow-trigger',
              'aria-expanded': isOverflowOpen,
            },
          },
        )
      : null;

    const overflowMenuElement =
      isOverflowOpen && overflowActions.length ? (
        <div
          className="cap-overflow-menu"
          ref={overflowMenuRef}
          role="menu"
          style={overflowMenuStyle ?? undefined}
        >
          {overflowActions.map((action) => (
            <button
              key={action.id}
              type="button"
              className="cap-overflow-item"
              onClick={() => handleOverflowItemClick(action)}
              disabled={action.disabled}
              role="menuitem"
            >
              <span className="cap-overflow-icon">{action.icon}</span>
              <span className="cap-overflow-label">{action.label}</span>
            </button>
          ))}
        </div>
      ) : null;

    return (
      <div
        ref={ref}
        className={`context-action-palette ${className ?? ''}`}
        style={style}
        data-testid="context-action-palette"
        data-context-action-palette
      >
      <div className="cap-actions-row">
        <div className="cap-slot">{renderActions(primaryActions)}</div>
        {overflowTriggerElement}
      </div>
        {overflowMenuElement}
      </div>
    );
  },
);

ContextActionPalette.displayName = 'ContextActionPalette';
