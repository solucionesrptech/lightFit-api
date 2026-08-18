import {
  FileValidationError,
  MAX_AVATAR_BYTES,
  validateImageBuffer,
} from '../../common/files/file-validation.util';

function jpegBuffer(): Buffer {
  return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
}

function pngBuffer(): Buffer {
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
  ]);
}

function webpBuffer(): Buffer {
  const buf = Buffer.alloc(12);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(4, 4);
  buf.write('WEBP', 8);
  return buf;
}

describe('validateImageBuffer', () => {
  it('acepta JPEG con extensión y MIME coherentes', () => {
    const result = validateImageBuffer({
      buffer: jpegBuffer(),
      originalName: 'captura.jpg',
      declaredMime: 'image/jpeg',
    });
    expect(result.mimeType).toBe('image/jpeg');
    expect(result.extension).toBe('jpg');
  });

  it('acepta PNG y WebP válidos', () => {
    expect(
      validateImageBuffer({
        buffer: pngBuffer(),
        originalName: 'a.png',
        declaredMime: 'image/png',
      }).mimeType,
    ).toBe('image/png');
    expect(
      validateImageBuffer({
        buffer: webpBuffer(),
        originalName: 'a.webp',
        declaredMime: 'image/webp',
      }).mimeType,
    ).toBe('image/webp');
  });

  it('rechaza vacío', () => {
    expect(() =>
      validateImageBuffer({ buffer: Buffer.alloc(0), originalName: 'a.jpg' }),
    ).toThrow(FileValidationError);
  });

  it('rechaza HEIC por extensión', () => {
    try {
      validateImageBuffer({
        buffer: jpegBuffer(),
        originalName: 'foto.heic',
      });
      fail('debía lanzar');
    } catch (error) {
      expect(error).toBeInstanceOf(FileValidationError);
      expect((error as FileValidationError).code).toBe(
        'UPLOAD_UNSUPPORTED_MEDIA',
      );
    }
  });

  it('rechaza SVG por extensión', () => {
    try {
      validateImageBuffer({
        buffer: jpegBuffer(),
        originalName: 'icon.svg',
      });
      fail('debía lanzar');
    } catch (error) {
      expect(error).toBeInstanceOf(FileValidationError);
      expect((error as FileValidationError).code).toBe(
        'UPLOAD_UNSUPPORTED_MEDIA',
      );
    }
  });

  it('rechaza extensión incompatible con magic', () => {
    expect(() =>
      validateImageBuffer({
        buffer: jpegBuffer(),
        originalName: 'a.png',
      }),
    ).toThrow(FileValidationError);
  });

  it('respeta maxBytes personalizado (avatar 2 MB)', () => {
    const oversized = Buffer.concat([
      jpegBuffer(),
      Buffer.alloc(MAX_AVATAR_BYTES),
    ]);
    try {
      validateImageBuffer({
        buffer: oversized,
        originalName: 'avatar.jpg',
        declaredMime: 'image/jpeg',
        maxBytes: MAX_AVATAR_BYTES,
      });
      fail('debía lanzar');
    } catch (error) {
      expect(error).toBeInstanceOf(FileValidationError);
      expect((error as FileValidationError).code).toBe('UPLOAD_TOO_LARGE');
    }
  });
});
