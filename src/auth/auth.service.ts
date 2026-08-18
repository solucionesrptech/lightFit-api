import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import { PasswordService } from './crypto/password.service';
import {
  generateRefreshToken,
  hashRefreshToken,
} from './crypto/refresh-token.util';
import {
  AccessTokenPayload,
  AuthTokensResponse,
  AuthUserDto,
} from './jwt/access-token.types';
import { RefreshTokensRepository } from './refresh-tokens.repository';
import { UsersRepository } from '../users/users.repository';

const INVALID_CREDENTIALS = {
  code: 'AUTH_INVALID_CREDENTIALS',
  message: 'Credenciales inválidas',
} as const;

const REFRESH_INVALID = {
  code: 'AUTH_REFRESH_INVALID',
  message: 'Sesión inválida o expirada',
} as const;

export type RequestMeta = {
  userAgent?: string | null;
  ipAddress?: string | null;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly refreshTokensRepository: RefreshTokensRepository,
    private readonly passwordService: PasswordService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async login(
    email: string,
    password: string,
    meta: RequestMeta,
  ): Promise<{ body: AuthTokensResponse; refreshToken: string }> {
    const user = await this.usersRepository.findByEmail(email);

    if (!user || !user.isActive) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const passwordOk = await this.passwordService.verify(
      user.passwordHash,
      password,
    );
    if (!passwordOk) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    return this.issueSession(user, meta);
  }

  async refresh(
    rawRefreshToken: string | undefined,
    meta: RequestMeta,
  ): Promise<{ body: AuthTokensResponse; refreshToken: string }> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException(REFRESH_INVALID);
    }

    const tokenHash = hashRefreshToken(rawRefreshToken);
    const existing =
      await this.refreshTokensRepository.findByTokenHash(tokenHash);

    if (!existing) {
      throw new UnauthorizedException(REFRESH_INVALID);
    }

    if (existing.revokedAt !== null) {
      await this.refreshTokensRepository.revokeAllActiveForUser(
        existing.userId,
      );
      throw new UnauthorizedException(REFRESH_INVALID);
    }

    if (existing.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException(REFRESH_INVALID);
    }

    const user = await this.usersRepository.findById(existing.userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedException(REFRESH_INVALID);
    }

    const nextRaw = generateRefreshToken();
    const nextHash = hashRefreshToken(nextRaw);
    const refreshTtl = this.getRefreshTtlSeconds();
    const expiresAt = new Date(Date.now() + refreshTtl * 1000);

    await this.refreshTokensRepository.rotate(existing.id, {
      userId: user.id,
      tokenHash: nextHash,
      expiresAt,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
    });

    const body = await this.buildTokensResponse(user);
    return { body, refreshToken: nextRaw };
  }

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) {
      return;
    }

    const tokenHash = hashRefreshToken(rawRefreshToken);
    const existing =
      await this.refreshTokensRepository.findByTokenHash(tokenHash);

    if (existing && existing.revokedAt === null) {
      await this.refreshTokensRepository.revokeById(existing.id);
    }
  }

  private async issueSession(
    user: User,
    meta: RequestMeta,
  ): Promise<{ body: AuthTokensResponse; refreshToken: string }> {
    const rawRefresh = generateRefreshToken();
    const tokenHash = hashRefreshToken(rawRefresh);
    const refreshTtl = this.getRefreshTtlSeconds();

    await this.refreshTokensRepository.create({
      tokenHash,
      expiresAt: new Date(Date.now() + refreshTtl * 1000),
      userAgent: meta.userAgent ?? null,
      ipAddress: meta.ipAddress ?? null,
      user: { connect: { id: user.id } },
    });

    const body = await this.buildTokensResponse(user);
    return { body, refreshToken: rawRefresh };
  }

  private async buildTokensResponse(user: User): Promise<AuthTokensResponse> {
    const expiresIn = this.getAccessTtlSeconds();
    const payload: AccessTokenPayload = { sub: user.id };
    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn,
    });

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn,
      user: this.toAuthUser(user),
    };
  }

  toAuthUser(user: User): AuthUserDto {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      timezone: user.timezone,
    };
  }

  getAccessTtlSeconds(): number {
    return Number(this.configService.getOrThrow('JWT_ACCESS_TTL_SECONDS'));
  }

  getRefreshTtlSeconds(): number {
    return Number(this.configService.getOrThrow('REFRESH_TOKEN_TTL_SECONDS'));
  }

  isCookieSecure(): boolean {
    return this.configService.getOrThrow<string>('COOKIE_SECURE') === 'true';
  }
}
