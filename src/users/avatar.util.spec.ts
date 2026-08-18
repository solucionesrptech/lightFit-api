import {
  AVATAR_RESOURCE_PATH,
  buildAvatarStorageKey,
  mimeFromAvatarStorageKey,
} from './avatar.util';

describe('avatar.util', () => {
  it('buildAvatarStorageKey usa ruta users/{id}/avatar/{file}', () => {
    const key = buildAvatarStorageKey({ userId: 'user-1', extension: 'jpg' });
    expect(key).toMatch(/^users\/user-1\/avatar\/.+\.jpg$/);
    expect(key.includes('/2026/')).toBe(false);
  });

  it('mimeFromAvatarStorageKey deriva content-type de la extensión', () => {
    expect(mimeFromAvatarStorageKey('users/u/avatar/a.png')).toBe('image/png');
    expect(mimeFromAvatarStorageKey('users/u/avatar/a.webp')).toBe(
      'image/webp',
    );
    expect(mimeFromAvatarStorageKey('users/u/avatar/a.jpg')).toBe('image/jpeg');
  });

  it('AVATAR_RESOURCE_PATH es relativa (sin host)', () => {
    expect(AVATAR_RESOURCE_PATH.startsWith('http')).toBe(false);
    expect(AVATAR_RESOURCE_PATH).toBe('/users/me/avatar');
  });
});
