import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { LocalStorageProvider } from './local-storage.provider';

describe('LocalStorageProvider', () => {
  const previous = process.env.UPLOAD_LOCAL_ROOT;
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'lf-upload-'));
    process.env.UPLOAD_LOCAL_ROOT = root;
  });

  afterEach(async () => {
    if (previous === undefined) {
      delete process.env.UPLOAD_LOCAL_ROOT;
    } else {
      process.env.UPLOAD_LOCAL_ROOT = previous;
    }
    await fs.rm(root, { recursive: true, force: true });
  });

  describe('resolveSafe', () => {
    it('resuelve claves dentro del root', () => {
      const provider = new LocalStorageProvider();
      const resolved = provider.resolveSafe('users/u1/2026/07/a.jpg');
      expect(resolved.startsWith(path.resolve(root))).toBe(true);
    });

    it('rechaza path traversal', () => {
      const provider = new LocalStorageProvider();
      expect(() => provider.resolveSafe('../outside.jpg')).toThrow();
      expect(() => provider.resolveSafe('users/../../etc/passwd')).toThrow();
    });
  });

  describe('get', () => {
    it('lee un archivo previamente escrito con put', async () => {
      const provider = new LocalStorageProvider();
      const key = 'users/u1/2026/07/capture.jpg';
      const body = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
      await provider.put({
        key,
        body,
        contentType: 'image/jpeg',
      });

      const read = await provider.get(key);
      expect(Buffer.compare(read, body)).toBe(0);
    });

    it('lanza STORAGE_NOT_FOUND sin filtrar rutas físicas', async () => {
      const provider = new LocalStorageProvider();
      await expect(provider.get('users/u1/missing.jpg')).rejects.toThrow(
        'STORAGE_NOT_FOUND',
      );

      try {
        await provider.get('users/u1/missing.jpg');
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        expect(message).not.toContain(root);
        expect(message).not.toMatch(/[\\/]/);
      }
    });
  });
});
