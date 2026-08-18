export type CanonicalImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export type ValidatedImageFile = {
  mimeType: CanonicalImageMime;
  extension: 'jpg' | 'png' | 'webp';
  byteSize: number;
};

const JPEG = Buffer.from([0xff, 0xd8, 0xff]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const ALLOWED_DECLARED_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_EXT = new Set(['jpg', 'jpeg', 'png', 'webp']);

export class FileValidationError extends Error {
  constructor(
    readonly code:
      'UPLOAD_INVALID' | 'UPLOAD_TOO_LARGE' | 'UPLOAD_UNSUPPORTED_MEDIA',
    message: string,
  ) {
    super(message);
    this.name = 'FileValidationError';
  }
}

/** Límite por defecto para capturas OCR / imports. */
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

/** Límite para foto de perfil. */
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

function startsWith(buf: Buffer, prefix: Buffer): boolean {
  if (buf.length < prefix.length) {
    return false;
  }
  return prefix.compare(buf, 0, prefix.length, 0, prefix.length) === 0;
}

function detectMagic(buffer: Buffer): CanonicalImageMime | null {
  if (startsWith(buffer, JPEG)) {
    return 'image/jpeg';
  }
  if (startsWith(buffer, PNG)) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function extensionFromName(originalName: string | undefined): string | null {
  if (!originalName) {
    return null;
  }
  const base = originalName.split(/[/\\]/).pop() ?? '';
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) {
    return null;
  }
  return base.slice(idx + 1).toLowerCase();
}

function mimeToExt(mime: CanonicalImageMime): 'jpg' | 'png' | 'webp' {
  if (mime === 'image/jpeg') {
    return 'jpg';
  }
  if (mime === 'image/png') {
    return 'png';
  }
  return 'webp';
}

function extCompatible(ext: string | null, mime: CanonicalImageMime): boolean {
  if (!ext) {
    return false;
  }
  if (!ALLOWED_EXT.has(ext)) {
    return false;
  }
  if (mime === 'image/jpeg') {
    return ext === 'jpg' || ext === 'jpeg';
  }
  if (mime === 'image/png') {
    return ext === 'png';
  }
  return ext === 'webp';
}

function declaredCompatible(
  declared: string | undefined,
  mime: CanonicalImageMime,
): boolean {
  if (!declared) {
    return true;
  }
  const normalized = declared.toLowerCase().trim();
  if (!ALLOWED_DECLARED_MIME.has(normalized)) {
    return false;
  }
  if (normalized === 'image/jpg' || normalized === 'image/jpeg') {
    return mime === 'image/jpeg';
  }
  return normalized === mime;
}

function formatMaxLabel(maxBytes: number): string {
  const mb = maxBytes / (1024 * 1024);
  if (Number.isInteger(mb)) {
    return `${mb} MB`;
  }
  return `${mb.toFixed(1)} MB`;
}

export function validateImageBuffer(input: {
  buffer: Buffer;
  originalName?: string;
  declaredMime?: string;
  size?: number;
  /** Si se omite, usa MAX_UPLOAD_BYTES (capturas). */
  maxBytes?: number;
}): ValidatedImageFile {
  const byteSize = input.size ?? input.buffer.byteLength;
  const maxBytes = input.maxBytes ?? MAX_UPLOAD_BYTES;

  if (!input.buffer || byteSize <= 0 || input.buffer.byteLength <= 0) {
    throw new FileValidationError(
      'UPLOAD_INVALID',
      'El archivo está vacío o no es válido',
    );
  }

  if (byteSize > maxBytes) {
    throw new FileValidationError(
      'UPLOAD_TOO_LARGE',
      `El archivo supera el tamaño máximo permitido (${formatMaxLabel(maxBytes)})`,
    );
  }

  const ext = extensionFromName(input.originalName);
  if (ext === 'svg') {
    throw new FileValidationError(
      'UPLOAD_UNSUPPORTED_MEDIA',
      'El formato SVG no está permitido',
    );
  }
  if (ext === 'heic' || ext === 'heif') {
    throw new FileValidationError(
      'UPLOAD_UNSUPPORTED_MEDIA',
      'El formato HEIC/HEIF no está soportado en esta versión',
    );
  }

  const magic = detectMagic(input.buffer);
  if (!magic) {
    throw new FileValidationError(
      'UPLOAD_UNSUPPORTED_MEDIA',
      'Tipo de archivo no reconocido o no permitido',
    );
  }

  if (!extCompatible(ext, magic)) {
    throw new FileValidationError(
      'UPLOAD_UNSUPPORTED_MEDIA',
      'La extensión no coincide con el contenido del archivo',
    );
  }

  if (!declaredCompatible(input.declaredMime, magic)) {
    throw new FileValidationError(
      'UPLOAD_UNSUPPORTED_MEDIA',
      'El tipo declarado no coincide con el contenido del archivo',
    );
  }

  return {
    mimeType: magic,
    extension: mimeToExt(magic),
    byteSize,
  };
}
