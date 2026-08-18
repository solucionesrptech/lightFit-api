import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('hashea y verifica con Argon2', async () => {
    const hash = await service.hash('password-segura-123');
    expect(hash).not.toContain('password-segura-123');
    await expect(service.verify(hash, 'password-segura-123')).resolves.toBe(
      true,
    );
    await expect(service.verify(hash, 'otra')).resolves.toBe(false);
  });
});
