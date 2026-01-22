import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { EditorSurface } from '../../editor/EditorSurface';
import type {
  NormalizationResult,
  HeadingLevel,
} from '../../utils/textStructureNormalizer';
import { normalizeTextStructure, textStructureHash } from '../../utils/textStructureNormalizer';
import type { TextNormalizationReceipt } from '../../canvas/blockTypes';
import './TextStructureNormalizationModal.css';
import { sanitizeUnsafeImages } from '../../utils/unsafeImageSanitizer';

interface TextStructureNormalizationModalProps {
  open: boolean;
  blockId: string;
  originalHtml: string;
  originalText: string;
  onCancel: () => void;
  onApply: (normalizedResult: NormalizationResult, receipt: TextNormalizationReceipt) => void;
}

const decodeHtmlEntities = (value: string) => {
  if (typeof document === 'undefined') return value;
  const div = document.createElement('div');
  div.innerHTML = value;
  return div.textContent ?? value;
};

const mapExistingHeadings = (html: string, lines: string[]): Map<number, HeadingLevel> => {
  const headingMap = new Map<number, HeadingLevel>();
  const regex = /<h([1-3])[^>]*>(.*?)<\/h\1>/gi;
  let match: RegExpExecArray | null = null;
  let searchIndex = 0;
  while ((match = regex.exec(html))) {
    const level = Number(match[1]) as HeadingLevel;
    const decoded = decodeHtmlEntities(match[2]).trim();
    for (let i = searchIndex; i < lines.length; i += 1) {
      if (lines[i].trim() === decoded && !headingMap.has(i)) {
        headingMap.set(i, level);
        searchIndex = i + 1;
        break;
      }
    }
  }
  return headingMap;
};

const buildReceipt = (options: {
  blockId: string;
  originalText: string;
  normalizedResult: NormalizationResult;
}): TextNormalizationReceipt => ({
  id: `norm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  timestamp: Date.now(),
  userId: 'local user',
  blockId: options.blockId,
  action: 'Structure normalization (user-approved)',
  proposalDecision: 'accept',
  headingDepth: 2,
  rulesApplied: options.normalizedResult.report.rulesApplied,
  headingApplications: options.normalizedResult.report.appliedHeadings.map((heading) => {
    const line = options.normalizedResult.normalizedText.split('\n')[heading.lineIndex] ?? '';
    return {
      ...heading,
      text: line,
    };
  }),
  listSegments: [
    ...options.normalizedResult.report.unorderedListSegments,
    ...options.normalizedResult.report.orderedListSegments,
  ],
  hashBefore: textStructureHash(options.originalText),
  hashAfter: textStructureHash(options.normalizedResult.normalizedText),
});

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

type ChangeType = 'heading' | 'list';

interface StructureChange {
  id: string;
  type: ChangeType;
  segmentIndex: number;
  normalizedLines: string[];
  originalLines: string[];
  level?: HeadingLevel;
  ordered?: boolean;
  lineIndexes: number[];
  startLine?: number;
}

const TextStructureNormalizationModal: React.FC<TextStructureNormalizationModalProps> = ({
  open,
  blockId,
  originalHtml,
  originalText,
  onCancel,
  onApply,
}) => {

  const textLines = useMemo(() => originalText.split('\n'), [originalText]);
  const existingHeadingLevels = useMemo(
    () => mapExistingHeadings(originalHtml, textLines),
    [originalHtml, textLines],
  );

  const sanitizedOriginalHtml = useMemo(
    () => sanitizeUnsafeImages(originalHtml),
    [originalHtml],
  );

  const normalizedResult = useMemo(
    () =>
      normalizeTextStructure(originalText, {
        existingHeadingLevels,
      }),
    [originalText, existingHeadingLevels],
  );

  const changeCandidates = useMemo(() => {
    const changes: StructureChange[] = [];
    normalizedResult.tree.forEach((segment, segmentIndex) => {
      if (segment.type === 'heading' && !existingHeadingLevels.has(segment.lineIndex)) {
        changes.push({
          id: `heading-${segment.lineIndex}-${segment.text}`,
          type: 'heading',
          segmentIndex,
          normalizedLines: [segment.text],
          originalLines: [segment.originalLine],
          level: segment.level,
          lineIndexes: [segment.lineIndex],
        });
      }
      if (segment.type === 'unordered_list' || segment.type === 'ordered_list') {
        changes.push({
          id: `${segment.type}-${segment.startLine}-${segment.items.length}-${segment.items.join('|')}`,
          type: 'list',
          segmentIndex,
          normalizedLines: segment.items,
          originalLines: segment.originalLines,
          ordered: segment.type === 'ordered_list',
          lineIndexes: segment.lineIndexes,
          startLine: segment.startLine,
        });
      }
    });
    return changes;
  }, [normalizedResult.tree, existingHeadingLevels]);

  const changeBySegmentIndex = useMemo(() => {
    const map = new Map<number, StructureChange>();
    changeCandidates.forEach((change) => {
      map.set(change.segmentIndex, change);
    });
    return map;
  }, [changeCandidates]);

  const [acceptedChanges, setAcceptedChanges] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const initialState: Record<string, boolean> = {};
    changeCandidates.forEach((change) => {
      initialState[change.id] = true;
    });
    setAcceptedChanges(initialState);
  }, [changeCandidates]);

  const toggleChange = (changeId: string) => {
    setAcceptedChanges((prev) => ({
      ...prev,
      [changeId]: !prev[changeId],
    }));
  };

  const whitespaceChanged = normalizedResult.report.rulesApplied.includes(
    'A: Whitespace normalization',
  );

  const acceptedHeadings = changeCandidates.filter(
    (change) => change.type === 'heading' && acceptedChanges[change.id],
  ).length;
  const acceptedLists = changeCandidates.filter(
    (change) => change.type === 'list' && acceptedChanges[change.id],
  ).length;

  const summaryItems = [
    {
      key: 'headings',
      label: 'Headings inferred',
      value: acceptedHeadings,
    },
    {
      key: 'lists',
      label: 'Lists normalized',
      value: acceptedLists,
    },
    {
      key: 'whitespace',
      label: 'Whitespace adjusted',
      value: whitespaceChanged ? 'Yes' : 'No',
    },
    {
      key: 'rewritten',
      label: 'Text rewritten',
      value: 'No',
    },
  ];

  const renderSegment = (
    segment: NormalizationResult['tree'][number],
    index: number,
  ) => {
    const change = changeBySegmentIndex.get(index);
    const isAccepted = change ? acceptedChanges[change.id] ?? true : true;
    if (segment.type === 'paragraph') {
      return (
        <p key={`segment-${index}`} className="normalize-structure-modal__paragraph">
          {segment.text}
        </p>
      );
    }
    if (segment.type === 'blank') {
      return (
        <p
          key={`segment-${index}`}
          className="normalize-structure-modal__paragraph normalize-structure-modal__blank"
          aria-hidden="true"
        >
          &nbsp;
        </p>
      );
    }
    if (segment.type === 'heading') {
      const HeadingTag = `h${segment.level}` as keyof JSX.IntrinsicElements;
      const displayText = isAccepted
        ? segment.text
        : change?.originalLines[0] ?? segment.originalLine ?? segment.text;
      return (
        <div
          key={`segment-${index}`}
          className={`normalize-structure-modal__heading-row ${
            change ? 'structure-change structure-change--heading' : ''
          } ${change && !isAccepted ? 'structure-change--rejected' : ''}`}
        >
          <HeadingTag className="normalize-structure-modal__heading-text">
            {displayText}
          </HeadingTag>
          {change ? (
            <label
              className="normalize-structure-modal__change-control"
              aria-label={isAccepted ? 'Accept heading' : 'Reject heading'}
            >
              <input
                type="checkbox"
                checked={isAccepted}
                onChange={() => toggleChange(change.id)}
              />
              <span className="normalize-structure-modal__change-control-label">
                {isAccepted ? 'Accepted' : 'Rejected'}
              </span>
            </label>
          ) : null}
        </div>
      );
    }
    if (segment.type === 'unordered_list' || segment.type === 'ordered_list') {
      const listTag = segment.type === 'unordered_list' ? 'ul' : 'ol';
      const changeClasses = change ? 'structure-change structure-change--list' : '';
      return (
        <div
          key={`segment-${index}`}
          className={`normalize-structure-modal__list-block ${changeClasses} ${
            change && !isAccepted ? 'structure-change--rejected' : ''
          }`}
        >
          {change ? (
            <label
              className="normalize-structure-modal__change-control normalize-structure-modal__change-control--list"
              aria-label={isAccepted ? 'Accept list' : 'Reject list'}
            >
              <input
                type="checkbox"
                checked={isAccepted}
                onChange={() => toggleChange(change.id)}
              />
              <span className="normalize-structure-modal__change-control-label">
                {isAccepted ? 'Accepted' : 'Rejected'}
              </span>
            </label>
          ) : null}
          {isAccepted ? (
            React.createElement(
              listTag,
              { className: 'normalize-structure-modal__list' },
              segment.items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>),
            )
          ) : (
            <div className="normalize-structure-modal__list-rejected">
              {(change?.originalLines ?? []).map((line, lineIndex) => (
                <p key={lineIndex}>{line}</p>
              ))}
            </div>
          )}
        </div>
      );
    }
    return null;
  };

  const previewNodes = normalizedResult.tree.map((segment, index) =>
    renderSegment(segment, index),
  );

  const buildFinalPreview = () => {
    const htmlParts: string[] = [];
    const textLines: string[] = [];
    normalizedResult.tree.forEach((segment, index) => {
      const change = changeBySegmentIndex.get(index);
      const isAccepted = change ? acceptedChanges[change.id] ?? true : true;
      if (segment.type === 'paragraph') {
        htmlParts.push(`<p>${escapeHtml(segment.text)}</p>`);
        textLines.push(segment.text);
        return;
      }
      if (segment.type === 'blank') {
        htmlParts.push('<p></p>');
        textLines.push('');
        return;
      }
      if (segment.type === 'heading') {
        if (!isAccepted) {
          const raw = change?.originalLines[0] ?? segment.originalLine ?? segment.text;
          htmlParts.push(`<p>${escapeHtml(raw)}</p>`);
          textLines.push(raw);
          return;
        }
        htmlParts.push(
          `<h${segment.level}>${escapeHtml(segment.text)}</h${segment.level}>`,
        );
        textLines.push(segment.text);
        return;
      }
      if (segment.type === 'unordered_list' || segment.type === 'ordered_list') {
        if (!isAccepted) {
          (change?.originalLines ?? []).forEach((line) => {
            htmlParts.push(`<p>${escapeHtml(line)}</p>`);
            textLines.push(line);
          });
          return;
        }
        const tag = segment.type === 'unordered_list' ? 'ul' : 'ol';
        const items = segment.items
          .map((item) => `<li>${escapeHtml(item)}</li>`)
          .join('');
        htmlParts.push(`<${tag}>${items}</${tag}>`);
        segment.items.forEach((item) => {
          textLines.push(item);
        });
        return;
      }
    });
    const rawHtml = htmlParts.join('\n');
    return { html: sanitizeUnsafeImages(rawHtml), text: textLines.join('\n') };
  };

  const buildEffectiveReport = () => {
    const acceptedHeadingIndexes = new Set<number>();
    const acceptedUnorderedStarts = new Set<number>();
    const acceptedOrderedStarts = new Set<number>();
    changeCandidates.forEach((change) => {
      if (!acceptedChanges[change.id]) return;
      if (change.type === 'heading') {
        change.lineIndexes.forEach((index) => acceptedHeadingIndexes.add(index));
        return;
      }
      if (change.type === 'list') {
        if (change.ordered) {
          if (change.startLine !== undefined) acceptedOrderedStarts.add(change.startLine);
          return;
        }
        if (change.startLine !== undefined) acceptedUnorderedStarts.add(change.startLine);
      }
    });

    const rules = normalizedResult.report.rulesApplied.filter((rule) => {
      if (rule === 'D: Heading conversion') return acceptedHeadingIndexes.size > 0;
      if (rule === 'B: Bullet list normalization')
        return acceptedUnorderedStarts.size > 0;
      if (rule === 'C: Numbered list normalization')
        return acceptedOrderedStarts.size > 0;
      if (rule === 'A: Whitespace normalization') return true;
      return false;
    });

    return {
      ...normalizedResult.report,
      rulesApplied: rules,
      appliedHeadings: normalizedResult.report.appliedHeadings.filter((application) =>
        acceptedHeadingIndexes.has(application.lineIndex),
      ),
      unorderedListSegments: normalizedResult.report.unorderedListSegments.filter(
        (segment) => acceptedUnorderedStarts.has(segment.startLine),
      ),
      orderedListSegments: normalizedResult.report.orderedListSegments.filter(
        (segment) => acceptedOrderedStarts.has(segment.startLine),
      ),
    };
  };

  const handleApply = () => {
    const preview = buildFinalPreview();
    const effectiveReport = buildEffectiveReport();
    const finalResult: NormalizationResult = {
      ...normalizedResult,
      html: preview.html,
      normalizedText: preview.text,
      report: effectiveReport,
    };
    const receipt = buildReceipt({
      blockId,
      originalText,
      normalizedResult: finalResult,
    });
    onApply(finalResult, receipt);
  };

  if (!open) return null;

  return createPortal(
    <div className="normalize-structure-modal__overlay">
      <section className="normalize-structure-modal" role="dialog" aria-modal="true">
        <header className="normalize-structure-modal__header">
          <h2>Normalize structure</h2>
          <button
            type="button"
            className="normalize-structure-modal__close"
            aria-label="Reject"
            onClick={onCancel}
          >
            ✕
          </button>
        </header>
        <div className="normalize-structure-modal__grid">
          <section className="normalize-structure-modal__column normalize-structure-modal__column--original">
            <div className="normalize-structure-modal__panel-header">
              <h3>Original (reference)</h3>
            </div>

            <div className="normalize-structure-modal__panel-body normalize-structure-modal__panel-body--original">
              <div className="normalize-structure-modal__scroll normalize-structure-modal__originalContent">
                <EditorSurface content={sanitizedOriginalHtml} isLocked />
              </div>
            </div>
          </section>
          <section className="normalize-structure-modal__column normalize-structure-modal__column--preview">
              <div className="normalize-structure-modal__panel-header normalize-structure-modal__panel-header--preview">
                <div>
                  <h3>Proposed (Preview)</h3>
                  <p className="normalize-structure-modal__tagline">★ DOMINANT SURFACE ★</p>
                </div>
              </div>
            <div className="normalize-structure-modal__panel-body normalize-structure-modal__panel-body--preview">
              <div className="normalize-structure-modal__scroll normalize-structure-modal__previewContent">
                <div className="normalize-structure-modal__preview-content">
                  {previewNodes}
                </div>
              </div>
            </div>
          </section>
          <section className="normalize-structure-modal__column normalize-structure-modal__column--summary">
            <div className="normalize-structure-modal__panel-header">
              <h3>Summary</h3>
              <p className="normalize-structure-modal__summary-note">Changes in this pass</p>
            </div>
            <div className="normalize-structure-modal__panel-body normalize-structure-modal__panel-body--summary">
              <ul className="normalize-structure-modal__summary-list">
                {summaryItems.map((item) => (
                  <li key={item.key}>
                    <span className="normalize-structure-modal__summary-label">{item.label}</span>
                    <span className="normalize-structure-modal__summary-value">{item.value}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
        <footer className="normalize-structure-modal__footer">
          <button
            type="button"
            className="normalize-structure-modal__button normalize-structure-modal__button--secondary"
            onClick={onCancel}
          >
            Reject
          </button>
          <button
            type="button"
            className="normalize-structure-modal__button normalize-structure-modal__button--primary"
            onClick={handleApply}
          >
            Apply changes
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  );
};

export default TextStructureNormalizationModal;
