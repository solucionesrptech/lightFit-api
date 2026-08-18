import { generateRefreshToken, hashRefreshToken } from './refresh-token.util';

describe('refresh-token.util', () => {
  it('genera tokens distintos de alta entropía', () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();
    expect(a).not.toEqual(b);
    expect(a.length).toBeGreaterThan(32);
  });

  it('hash SHA-256 es estable y distinto del valor en claro', () => {
    const token = 'token-de-prueba';
    const hash = hashRefreshToken(token);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).toBe(hashRefreshToken(token));
    expect(hash).not.toBe(token);
  });
});
