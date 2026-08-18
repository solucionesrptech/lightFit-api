import { Injectable, Logger } from '@nestjs/common';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { StorageProvider, StoragePutParams } from './storage-provider';

@Injectable()
export class LocalStorageProvider implements StorageProvider {
  readonly kind = 'LOCAL' as const;
  private readonly logger = new Logger(LocalStorageProvider.name);
  private readonly root: string;

  constructor() {
    this.root = path.resolve(
      process.env.UPLOAD_LOCAL_ROOT?.trim() ||
        path.join(process.cwd(), '.data', 'uploads'),
    );
  }

  getRoot(): string {
    return this.root;
  }

  async put(params: StoragePutParams): Promise<void> {
    const absolute = this.resolveSafe(params.key);
    await fs.mkdir(path.dirname(absolute), { recursive: true });
    await fs.writeFile(absolute, params.body);
  }

  async get(key: string): Promise<Buffer> {
    const absolute = this.resolveSafe(key);
    try {
      return await fs.readFile(absolute);
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String(error.code)
          : '';
      if (code === 'ENOENT') {
        throw new Error('STORAGE_NOT_FOUND');
      }
      this.logger.warn('No se pudo leer objeto de storage local');
      throw new Error('STORAGE_READ_FAILED');
    }
  }

  async delete(key: string): Promise<void> {
    const absolute = this.resolveSafe(key);
    try {
      await fs.unlink(absolute);
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String(error.code)
          : '';
      if (code !== 'ENOENT') {
        this.logger.warn('No se pudo eliminar objeto de storage local');
        throw error;
      }
    }
  }

  resolveSafe(key: string): string {
    const normalizedKey = key.replace(/\\/g, '/').replace(/^\/+/, '');
    if (
      normalizedKey.includes('..') ||
      path.isAbsolute(normalizedKey) ||
      normalizedKey.includes('\0')
    ) {
      throw new Error('storageKey inválida');
    }

    const resolved = path.resolve(this.root, normalizedKey);
    const rootWithSep = this.root.endsWith(path.sep)
      ? this.root
      : `${this.root}${path.sep}`;

    if (resolved !== this.root && !resolved.startsWith(rootWithSep)) {
      throw new Error('storageKey fuera del directorio permitido');
    }

    return resolved;
  }
}
