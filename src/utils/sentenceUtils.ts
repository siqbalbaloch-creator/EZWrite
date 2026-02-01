export type SentenceSlice = {
  text: string;
  start: number;
  end: number;
};

const isSentencePunctuation = (value: string) => value === '.' || value === '!' || value === '?';

export const normalizeSentenceForMatch = (text: string) => {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const unquoted =
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
      ? trimmed.slice(1, -1)
      : trimmed;
  return unquoted
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.!?]+$/g, '')
    .toLowerCase();
};

export const hashSentence = (text: string) => {
  const normalized = text.trim();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash +=
      (hash << 1) +
      (hash << 4) +
      (hash << 7) +
      (hash << 8) +
      (hash << 24);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

export const splitSentences = (text: string): SentenceSlice[] => {
  if (!text) return [];
  const slices: SentenceSlice[] = [];
  const length = text.length;
  let start = 0;
  let index = 0;

  while (index < length) {
    const char = text[index];
    if (isSentencePunctuation(char)) {
      let end = index + 1;
      while (end < length && isSentencePunctuation(text[end])) {
        end += 1;
      }
      const nextChar = text[end];
      if (end === length || (nextChar && /\s/.test(nextChar))) {
        slices.push({ text: text.slice(start, end), start, end });
        let nextStart = end;
        while (nextStart < length && /\s/.test(text[nextStart])) {
          nextStart += 1;
        }
        start = nextStart;
        index = nextStart;
        continue;
      }
    }
    index += 1;
  }

  if (start < length) {
    slices.push({ text: text.slice(start), start, end: length });
  }

  return slices.filter((slice) => slice.text.trim().length > 0);
};

export const normalizeSentenceSlice = (slice: SentenceSlice): SentenceSlice => {
  let { text, start, end } = slice;
  const leading = text.match(/^\s+/)?.[0].length ?? 0;
  const trailing = text.match(/\s+$/)?.[0].length ?? 0;
  if (leading || trailing) {
    text = text.slice(leading, text.length - trailing);
    start += leading;
    end -= trailing;
  }

  const duplicateMatch = text.match(/([.!?])\1+$/);
  if (duplicateMatch) {
    const removeCount = duplicateMatch[0].length - 1;
    if (removeCount > 0) {
      text = text.slice(0, -removeCount);
      end -= removeCount;
    }
  }

  return { text, start, end };
};

export const pickSentenceByAnchor = (
  text: string,
  anchorOffset: number,
): SentenceSlice | null => {
  const slices = splitSentences(text);
  if (slices.length === 0) return null;
  const anchored =
    slices.find(
      (slice) => anchorOffset >= slice.start && anchorOffset <= slice.end,
    ) ?? slices[0];
  return normalizeSentenceSlice(anchored);
};
