import { sanitizeOriginalFileName } from './original-filename.util';

describe('sanitizeOriginalFileName', () => {
  it('usa basename y elimina caracteres de control', () => {
    const dirty = `C:/tmp/fo${String.fromCharCode(0)}o.jpg`;
    expect(sanitizeOriginalFileName(dirty)).toBe('foo.jpg');
  });

  it('trunca a 180 caracteres', () => {
    const long = `${'a'.repeat(200)}.jpg`;
    const result = sanitizeOriginalFileName(long);
    expect(result).not.toBeNull();
    expect(result!.length).toBe(180);
  });

  it('devuelve null para vacío o solo puntos', () => {
    expect(sanitizeOriginalFileName('')).toBeNull();
    expect(sanitizeOriginalFileName('   ')).toBeNull();
    expect(sanitizeOriginalFileName('.')).toBeNull();
  });
});
