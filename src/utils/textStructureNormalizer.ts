export type HeadingLevel = 1 | 2 | 3

export interface HeadingCandidate {
  lineIndex: number
  text: string
  reason: 'all_caps' | 'numbered' | 'colon'
}

export interface HeadingSelection {
  lineIndex: number
  level: HeadingLevel
}

export interface ListSegment {
  type: 'unordered' | 'ordered'
  startLine: number
  items: string[]
}

export interface NormalizationReport {
  rulesApplied: string[]
  headingCandidates: HeadingCandidate[]
  appliedHeadings: HeadingSelection[]
  unorderedListSegments: ListSegment[]
  orderedListSegments: ListSegment[]
}

type Segment =
  | { type: 'paragraph'; text: string; lineIndex: number }
  | { type: 'blank' }
  | {
      type: 'heading';
      level: HeadingLevel;
      text: string;
      lineIndex: number;
      originalLine: string;
    }
  | {
      type: 'unordered_list';
      items: string[];
      startLine: number;
      lineIndexes: number[];
      originalLines: string[];
    }
  | {
      type: 'ordered_list';
      items: string[];
      startLine: number;
      lineIndexes: number[];
      originalLines: string[];
    }

export interface NormalizationResult {
  html: string
  normalizedText: string
  report: NormalizationReport
  tree: Segment[]
}

export interface NormalizationOptions {
  normalizeWhitespace?: boolean
  normalizeLists?: boolean
  normalizeHeadings?: boolean
  existingHeadingLevels?: Map<number, HeadingLevel>
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const hashString = (value: string) => {
  let hash = 0
  for (let i = 0; i < value.length; i += 1) {
    hash = (Math.imul(31, hash) + value.charCodeAt(i)) | 0
  }
  return `h${Math.abs(hash).toString(16)}`
}

type LineRecord = {
  text: string
  raw: string
}

const detectHeadingCandidates = (lines: LineRecord[]): HeadingCandidate[] => {
  const candidates: HeadingCandidate[] = []
  lines.forEach((line, index) => {
    if (!line.text) return
    const normalized = line.text.trim()
    if (!normalized) return
    if (/^[-*ƒ?›]\s/.test(normalized)) return
    if (/^\d+\.\s/.test(normalized) && normalized.length <= 200) {
      candidates.push({
        lineIndex: index,
        text: normalized,
        reason: 'numbered',
      })
      return
    }
    if (normalized.endsWith(':')) {
      candidates.push({
        lineIndex: index,
        text: normalized,
        reason: 'colon',
      })
      return
    }
    if (
      normalized.length <= 80 &&
      /[A-Z]/.test(normalized) &&
      normalized === normalized.toUpperCase()
    ) {
      candidates.push({
        lineIndex: index,
        text: normalized,
        reason: 'all_caps',
      })
    }
  })
  return candidates
}

const buildSegments = (
  lines: LineRecord[],
  headingSelections: Map<number, HeadingLevel>,
  normalizeLists: boolean,
) => {
  const segments: Segment[] = []
  let currentList:
    | {
        type: 'unordered_list'
        startLine: number
        items: string[]
        lineIndexes: number[]
      }
    | {
        type: 'ordered_list'
        startLine: number
        items: string[]
        lineIndexes: number[]
      }
    | null = null

  const flushList = () => {
    if (!currentList) return
    segments.push({
      type: currentList.type,
      startLine: currentList.startLine,
      items: currentList.items,
      lineIndexes: currentList.lineIndexes,
      originalLines: currentList.lineIndexes.map(
        (index) => lines[index]?.raw ?? '',
      ),
    } as Segment)
    currentList = null
  }

  const stripBullet = (text: string) => text.replace(/^([-*ƒ?›])\s+/, '')
  const stripNumber = (text: string) => text.replace(/^[0-9]+\.\s+/, '')

  lines.forEach((line, index) => {
    const trimmed = line.text
    if (!trimmed) {
      flushList()
      segments.push({ type: 'blank' })
      return
    }
    if (headingSelections.has(index)) {
      flushList()
      const level = headingSelections.get(index)!
      const content = trimmed.replace(/^([-*ƒ?›]|[0-9]+\.)\s+/, '')
      segments.push({
        type: 'heading',
        level,
        text: content,
        lineIndex: index,
      })
      return
    }

    if (normalizeLists) {
      const bulletMatch = trimmed.match(/^([-*ƒ?›])\s+(.*)$/)
      if (bulletMatch) {
        const content = stripBullet(trimmed)
        if (!currentList || currentList.type !== 'unordered_list') {
          flushList()
          currentList = {
            type: 'unordered_list',
            startLine: index,
            items: [],
            lineIndexes: [],
          }
        }
        currentList.items.push(content)
        currentList.lineIndexes.push(index)
        return
      }

      const numberedMatch = trimmed.match(/^([0-9]+)\.\s+(.*)$/)
      if (numberedMatch) {
        const content = stripNumber(trimmed)
        if (!currentList || currentList.type !== 'ordered_list') {
          flushList()
          currentList = {
            type: 'ordered_list',
            startLine: index,
            items: [],
            lineIndexes: [],
          }
        }
        currentList.items.push(content)
        currentList.lineIndexes.push(index)
        return
      }
    }

    flushList()
    segments.push({ type: 'paragraph', text: trimmed, lineIndex: index })
  })

  flushList()
  return segments
}

const segmentsToHtml = (segments: Segment[]) =>
  segments
    .map((segment) => {
      switch (segment.type) {
        case 'paragraph':
          return `<p>${escapeHtml(segment.text)}</p>`
        case 'blank':
          return '<p></p>'
        case 'heading':
          return `<h${segment.level}>${escapeHtml(segment.text)}</h${segment.level}>`
        case 'unordered_list':
          return `<ul>${segment.items
            .map((item) => `<li>${escapeHtml(item)}</li>`)
            .join('')}</ul>`
        case 'ordered_list':
          return `<ol>${segment.items
            .map((item) => `<li>${escapeHtml(item)}</li>`)
            .join('')}</ol>`
        default:
          return ''
      }
    })
    .join('\n')

const collectListSegments = (segments: Segment[]): ListSegment[] => {
  return segments
    .filter(
      (segment): segment is { type: 'unordered_list'; items: string[]; startLine: number } | { type: 'ordered_list'; items: string[]; startLine: number } => {
        return segment.type === 'unordered_list' || segment.type === 'ordered_list'
      },
    )
    .map((segment) => ({
      type: segment.type === 'unordered_list' ? 'unordered' : 'ordered',
      startLine: segment.startLine,
      items: segment.items,
    }))
}

export const normalizeTextStructure = (
  input: string,
  options: NormalizationOptions = {},
): NormalizationResult => {
  const opts = {
    normalizeWhitespace: options.normalizeWhitespace !== false,
    normalizeLists: options.normalizeLists !== false,
    normalizeHeadings: options.normalizeHeadings !== false,
    existingHeadingLevels: options.existingHeadingLevels,
  }

  const normalizedInput = input.replace(/\r\n/g, '\n')
  const rawLines = normalizedInput.split('\n')
  const lineRecords: LineRecord[] = []
  let blankCount = 0
  let cleanedWhitespace = false

  rawLines.forEach((line) => {
    const trimmed = opts.normalizeWhitespace ? line.trim() : line
    if (opts.normalizeWhitespace && trimmed !== line) {
      cleanedWhitespace = true
    }
    if (!trimmed && opts.normalizeWhitespace) {
      blankCount += 1
      if (blankCount <= 2) {
        lineRecords.push({ text: '', raw: line })
      } else {
        cleanedWhitespace = true
      }
      return
    }
    if (!trimmed && !opts.normalizeWhitespace) {
      lineRecords.push({ text: '', raw: line })
      return
    }
    blankCount = 0
    lineRecords.push({ text: trimmed, raw: line })
  })

  const headingCandidates = opts.normalizeHeadings ? detectHeadingCandidates(lineRecords) : []

  const headingSelectionMap = new Map<number, HeadingLevel>()
  const appliedHeadings: HeadingSelection[] = []

  if (opts.existingHeadingLevels) {
    opts.existingHeadingLevels.forEach((level, lineIndex) => {
      headingSelectionMap.set(lineIndex, level)
      appliedHeadings.push({ lineIndex, level })
    })
  }

  if (opts.normalizeHeadings) {
    headingCandidates.forEach((candidate) => {
      if (!headingSelectionMap.has(candidate.lineIndex)) {
        headingSelectionMap.set(candidate.lineIndex, 2)
        appliedHeadings.push({ lineIndex: candidate.lineIndex, level: 2 })
      }
    })
  }

  const segments = buildSegments(lineRecords, headingSelectionMap, opts.normalizeLists)
  const listSegments = collectListSegments(segments)

  const rulesApplied: string[] = []
  if (opts.normalizeWhitespace && cleanedWhitespace) {
    rulesApplied.push('A: Whitespace normalization')
  }
  if (opts.normalizeLists && listSegments.some((segment) => segment.type === 'unordered')) {
    rulesApplied.push('B: Bullet list normalization')
  }
  if (opts.normalizeLists && listSegments.some((segment) => segment.type === 'ordered')) {
    rulesApplied.push('C: Numbered list normalization')
  }
  if (opts.normalizeHeadings && appliedHeadings.length > 0) {
    rulesApplied.push('D: Heading conversion')
  }

  const html = segmentsToHtml(segments)
  const normalizedText = lineRecords.map((line) => line.text).join('\n')

  return {
    html,
    normalizedText,
    tree: segments,
    report: {
      rulesApplied,
      headingCandidates,
      appliedHeadings,
      unorderedListSegments: listSegments.filter((segment) => segment.type === 'unordered'),
      orderedListSegments: listSegments.filter((segment) => segment.type === 'ordered'),
    },
  }
}

export const textStructureHash = (value: string) => hashString(value)
