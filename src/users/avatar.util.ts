import { randomUUID } from 'node:crypto';

type AvatarMime = 'image/jpeg' | 'image/png' | 'image/webp';

/**
 * Ruta de avatar separada de capturas OCR
 * (`users/{userId}/{yyyy}/{mm}/…`).
 */
export function buildAvatarStorageKey(params: {
  userId: string;
  extension: 'jpg' | 'png' | 'webp';
}): string {
  return `users/${params.userId}/avatar/${randomUUID()}.${params.extension}`;
}

export function mimeFromAvatarStorageKey(storageKey: string): AvatarMime {
  const lower = storageKey.toLowerCase();
  if (lower.endsWith('.png')) {
    return 'image/png';
  }
  if (lower.endsWith('.webp')) {
    return 'image/webp';
  }
  return 'image/jpeg';
}

/**
 * Ruta relativa al prefijo `/api/v1` (sin host).
 * El frontend la consume con Authorization; StorageProvider no expone URLs públicas.
 */
export const AVATAR_RESOURCE_PATH = '/users/me/avatar';
