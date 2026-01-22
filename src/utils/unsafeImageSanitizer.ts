const PLACEHOLDER_HTML = '<div class="ezw-image-placeholder">[Image omitted]</div>';

const isUnsafeSrc = (src?: string) => {
  if (!src) return false;
  const normalized = src.trim().toLowerCase();
  return (
    normalized.startsWith('file://') ||
    normalized.includes('mshtmlclip')
  );
};

export const sanitizeUnsafeImages = (html: string) => {
  if (!html) return html;
  return html.replace(/<img\b[^>]*>/gi, (match) => {
    const srcMatch = match.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    const src = srcMatch?.[1];
    if (isUnsafeSrc(src)) {
      return PLACEHOLDER_HTML;
    }
    return match;
  });
};
