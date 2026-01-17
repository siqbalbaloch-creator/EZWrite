import React, {
  forwardRef,
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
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
  overflowGroups?: OverflowGroupConfig[];
  onPaletteInteract?: () => void;
  style?: CSSProperties;
  className?: string;
}

export interface OverflowGroupConfig {
  label?: string;
  count: number;
}

interface OverflowGroup {
  label?: string;
  actions: ContextActionItem[];
}

const DEFAULT_OVERFLOW_GROUPS: OverflowGroupConfig[] = [
  { label: 'Sorting', count: 2 },
  { label: 'Number format', count: 5 },
  { label: 'Alignment', count: 3 },
  { label: 'Text color', count: 6 },
  { label: 'Fill color', count: 6 },
];

const FALLBACK_GROUP_LABEL = 'Reset & Cleanup';

const groupOverflowActions = (
  actions: ContextActionItem[],
  config?: OverflowGroupConfig[],
): OverflowGroup[] => {
  if (!actions.length) return [];
  const groups: OverflowGroup[] = [];
  const sourceConfig = (config && config.length ? config : DEFAULT_OVERFLOW_GROUPS).slice();
  let index = 0;

  sourceConfig.forEach((group) => {
    if (index >= actions.length) return;
    const slice = actions.slice(index, index + group.count);
    if (slice.length === 0) return;
    groups.push({ label: group.label, actions: slice });
    index += group.count;
  });

  if (index < actions.length) {
    groups.push({ label: FALLBACK_GROUP_LABEL, actions: actions.slice(index) });
  }

  return groups.length ? groups : [{ actions }];
};

export const ContextActionPalette = forwardRef<HTMLDivElement, ContextActionPaletteProps>(
  function ContextActionPalette(
    {
      coreActions = [],
      contextActions = [],
      overflowActions = [],
      overflowGroups,
      onPaletteInteract,
      style,
      className,
    },
    ref,
  ) {
    const [isOverflowOpen, setIsOverflowOpen] = useState(false);
    const [clipboardHasText, setClipboardHasText] = useState(false);
    const paletteRootRef = useRef<HTMLDivElement | null>(null);
    const overflowMenuRef = useRef<HTMLDivElement | null>(null);
    const overflowTriggerRef = useRef<HTMLButtonElement | null>(null);

    type RenderButtonOptions = {
      buttonProps?: Partial<React.ButtonHTMLAttributes<HTMLButtonElement>>;
      buttonRef?: React.Ref<HTMLButtonElement>;
      wrapperRef?: React.Ref<HTMLSpanElement>;
      wrapperClassName?: string;
    };

    const refreshClipboardAvailability = useCallback(async () => {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
        setClipboardHasText(false);
        return;
      }
      try {
        const text = await navigator.clipboard.readText();
        setClipboardHasText(Boolean(text?.trim()));
      } catch {
        setClipboardHasText(false);
      }
    }, []);

    useEffect(() => {
      refreshClipboardAvailability();
      if (typeof document === 'undefined') {
        return undefined;
      }
      const handleCopy = () => {
        setClipboardHasText(true);
        refreshClipboardAvailability();
      };
      const handleCut = () => {
        refreshClipboardAvailability();
      };
      document.addEventListener('copy', handleCopy);
      document.addEventListener('cut', handleCut);
      return () => {
        document.removeEventListener('copy', handleCopy);
        document.removeEventListener('cut', handleCut);
      };
    }, [refreshClipboardAvailability]);

    const renderButton = (
      action: ContextActionItem,
      options: RenderButtonOptions = {},
    ) => {
      const { className: extraClassName, ...restButtonProps } = options.buttonProps ?? {};
      const { onMouseDown: userMouseDown, ...restButtonPropsWithoutMouse } = restButtonProps;
      const tooltipText = action.label ?? undefined;
      const tooltipForButton = action.disabled ? undefined : tooltipText;
      const wrapperTooltip = action.disabled ? tooltipText : undefined;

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
        data-tooltip={wrapperTooltip}
        title={wrapperTooltip ?? undefined}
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
            {...(tooltipForButton ? { 'data-tooltip': tooltipForButton } : {})}
          >
            {action.icon}
          </button>
        </span>
      );
    };

    const renderActions = (actions: ContextActionItem[]) =>
      actions.map((action) => renderButton(action));

    const decoratedCoreActions = useMemo(
      () =>
        coreActions.map((action) => {
          if (action.id === 'text-core-paste') {
            return {
              ...action,
              disabled: !clipboardHasText,
            };
          }
          return action;
        }),
      [coreActions, clipboardHasText],
    );
    const primaryActions = [...decoratedCoreActions, ...contextActions];

    const [activeOverflowGroup, setActiveOverflowGroup] = useState<number | null>(null);
    const [submenuPlacement, setSubmenuPlacement] = useState<'right' | 'left'>('right');
    const [submenuTop, setSubmenuTop] = useState(0);
    const submenuRef = useRef<HTMLDivElement | null>(null);
    const groupButtonRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

    const hideOverflow = useCallback(() => {
      setIsOverflowOpen(false);
      setActiveOverflowGroup(null);
    }, []);

    const toggleOverflow = () => {
      if (isOverflowOpen) {
        hideOverflow();
        return;
      }
      setIsOverflowOpen(true);
      setActiveOverflowGroup(null);
    };

    const [overflowMenuStyle, setOverflowMenuStyle] = useState<CSSProperties | null>(null);

    useEffect(() => {
      if (!isOverflowOpen) return undefined;
      const handlePointerDown = (event: PointerEvent) => {
        const target = event.target as Node | null;
        if (!target) return;
        if (
          paletteRootRef.current?.contains(target) ||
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
      if (!isOverflowOpen) return;
      refreshClipboardAvailability();
    }, [isOverflowOpen, refreshClipboardAvailability]);

    useEffect(() => {
      if (!overflowActions.length) {
        hideOverflow();
      }
    }, [overflowActions.length, hideOverflow]);

    useEffect(() => {
      if (!isOverflowOpen) {
        setOverflowMenuStyle(null);
        return undefined;
      }
      const trigger = overflowTriggerRef.current;
      const paletteRoot = paletteRootRef.current;
      if (!trigger || !paletteRoot || typeof window === 'undefined') return undefined;
      const rect = trigger.getBoundingClientRect();
      const paletteRect = paletteRoot.getBoundingClientRect();
      const right = Math.max(paletteRect.right - rect.right + 8, 8);
      setOverflowMenuStyle({
        position: 'absolute',
        top: rect.bottom - paletteRect.top + 6,
        right,
      });
      return undefined;
    }, [isOverflowOpen]);

    const handleOverflowItemClick = (action: ContextActionItem) => {
      if (action.disabled) return;
      action.onClick();
    };

    const overflowGroupsData = useMemo(
      () => groupOverflowActions(overflowActions, overflowGroups),
      [overflowActions, overflowGroups],
    );

    useLayoutEffect(() => {
      if (!isOverflowOpen || activeOverflowGroup === null) {
        setSubmenuTop(0);
        setSubmenuPlacement('right');
        return;
      }
      const menuRect = overflowMenuRef.current?.getBoundingClientRect();
      const button = groupButtonRefs.current.get(activeOverflowGroup);
      const buttonRect = button?.getBoundingClientRect();
      if (!menuRect || !buttonRect) return;
      setSubmenuTop(buttonRect.top - menuRect.top);
      const submenuWidth = submenuRef.current?.offsetWidth ?? 220;
      const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : Infinity;
      const shouldFlip = menuRect.right + submenuWidth + 8 > viewportWidth;
      setSubmenuPlacement(shouldFlip ? 'left' : 'right');
    }, [activeOverflowGroup, isOverflowOpen, overflowGroupsData.length]);

    useEffect(() => {
      groupButtonRefs.current.clear();
    }, [overflowGroupsData.length]);

    const setPaletteRef = useCallback(
      (node: HTMLDivElement | null) => {
        paletteRootRef.current = node;
        if (!ref) return;
        if (typeof ref === 'function') {
          ref(node);
          return;
        }
        (ref as React.MutableRefObject<HTMLDivElement | null>).current = node;
      },
      [ref],
    );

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
      isOverflowOpen && overflowGroupsData.length ? (
          <div
            className="cap-overflow-menu"
            ref={overflowMenuRef}
            role="menu"
            style={overflowMenuStyle ?? undefined}
            onPointerDownCapture={onPaletteInteract}
          >
          <div className="cap-overflow-main-list">
            {overflowGroupsData.map((group, groupIndex) => (
              <button
                key={`overflow-main-${groupIndex}`}
                type="button"
                className={`cap-overflow-main-item${
                  activeOverflowGroup === groupIndex ? ' is-active' : ''
                }`}
                onClick={() => setActiveOverflowGroup(groupIndex)}
                onMouseEnter={() => setActiveOverflowGroup(groupIndex)}
                ref={(el) => {
                  if (el) {
                    groupButtonRefs.current.set(groupIndex, el);
                  } else {
                    groupButtonRefs.current.delete(groupIndex);
                  }
                }}
              >
                <span>{group.label ?? `Group ${groupIndex + 1}`}</span>
                <span className="cap-overflow-group-chevron" aria-hidden="true">
                  ›
                </span>
              </button>
            ))}
          </div>
          {activeOverflowGroup !== null && overflowGroupsData[activeOverflowGroup] && (
            <div
              ref={submenuRef}
              className={`cap-overflow-submenu cap-overflow-submenu-${submenuPlacement}`}
              style={{ top: `${submenuTop}px` }}
            >
              {overflowGroupsData[activeOverflowGroup].actions.map((action) => (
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
          )}
        </div>
      ) : null;

    return (
      <div
        ref={setPaletteRef}
        className={`context-action-palette ${className ?? ''}`}
        style={style}
        data-testid="context-action-palette"
        data-context-action-palette
        onPointerDownCapture={onPaletteInteract}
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
