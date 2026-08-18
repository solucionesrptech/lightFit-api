import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { RefreshTokensRepository } from './refresh-tokens.repository';
import { UsersRepository } from '../users/users.repository';
import { hashRefreshToken } from './crypto/refresh-token.util';

describe('AuthService', () => {
  const usersRepository = {
    findByEmail: jest.fn(),
    findById: jest.fn(),
  };
  const refreshTokensRepository = {
    create: jest.fn(),
    findByTokenHash: jest.fn(),
    rotate: jest.fn(),
    revokeById: jest.fn(),
    revokeAllActiveForUser: jest.fn(),
  };
  const passwordService = {
    hash: jest.fn(),
    verify: jest.fn(),
  };
  const jwtService = {
    signAsync: jest.fn().mockResolvedValue('access.jwt'),
  };
  const configService = {
    getOrThrow: jest.fn((key: string) => {
      const map: Record<string, string> = {
        JWT_ACCESS_SECRET: 'test-secret-at-least-16',
        JWT_ACCESS_TTL_SECONDS: '900',
        REFRESH_TOKEN_TTL_SECONDS: '604800',
        COOKIE_SECURE: 'false',
      };
      return map[key];
    }),
  };

  const service = new AuthService(
    usersRepository as unknown as UsersRepository,
    refreshTokensRepository as unknown as RefreshTokensRepository,
    passwordService,
    jwtService as unknown as JwtService,
    configService as unknown as ConfigService,
  );

  const activeUser = {
    id: 'user-1',
    email: 'roberto@test.local',
    displayName: 'Roberto',
    passwordHash: 'hash',
    timezone: 'America/Santiago',
    isActive: true,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('login rechaza credenciales con el mismo tipo de error', async () => {
    usersRepository.findByEmail.mockResolvedValue(null);
    await expect(
      service.login('a@b.com', 'password123', {}),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refresh con token revocado revoca todas las sesiones activas', async () => {
    const raw = 'old-refresh-token-value';
    refreshTokensRepository.findByTokenHash.mockResolvedValue({
      id: 'rt-1',
      userId: 'user-1',
      tokenHash: hashRefreshToken(raw),
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(service.refresh(raw, {})).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(refreshTokensRepository.revokeAllActiveForUser).toHaveBeenCalledWith(
      'user-1',
    );
  });

  it('login exitoso no revoca otros refresh', async () => {
    usersRepository.findByEmail.mockResolvedValue(activeUser);
    passwordService.verify.mockResolvedValue(true);
    refreshTokensRepository.create.mockResolvedValue({});

    const result = await service.login('roberto@test.local', 'password123', {});
    expect(result.body.accessToken).toBe('access.jwt');
    expect(result.body.user.displayName).toBe('Roberto');
    expect(
      refreshTokensRepository.revokeAllActiveForUser,
    ).not.toHaveBeenCalled();
    expect(refreshTokensRepository.create).toHaveBeenCalled();
  });
});
