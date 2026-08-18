import * as path from 'node:path';

const MAX_ORIGINAL_NAME_LENGTH = 180;

export function sanitizeOriginalFileName(
  originalName: string | undefined,
): string | null {
  if (!originalName || originalName.trim() === '') {
    return null;
  }

  let base = path.basename(originalName.replace(/\\/g, '/'));
  base = [...base]
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('')
    .trim();

  if (base === '' || base === '.' || base === '..') {
    return null;
  }

  if (base.length > MAX_ORIGINAL_NAME_LENGTH) {
    base = base.slice(0, MAX_ORIGINAL_NAME_LENGTH);
  }

  return base;
}
