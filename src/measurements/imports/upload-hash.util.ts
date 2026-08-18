import { createHash, randomUUID } from 'node:crypto';

export function sha256Buffer(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

export function buildStorageKey(params: {
  userId: string;
  extension: 'jpg' | 'png' | 'webp';
  now?: Date;
}): string {
  const now = params.now ?? new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `users/${params.userId}/${yyyy}/${mm}/${randomUUID()}.${params.extension}`;
}
