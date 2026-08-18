import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle, SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import {
  REFRESH_COOKIE_NAME,
  buildClearRefreshCookieOptions,
  buildRefreshCookieOptions,
} from './cookies/refresh-cookie';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { UsersService } from '../users/users.service';

@Controller()
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
  ) {}

  @Post('auth/login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(dto.email, dto.password, {
      userAgent: req.headers['user-agent'] ?? null,
      ipAddress: req.ip ?? null,
    });

    this.setRefreshCookie(res, result.refreshToken);
    return { data: result.body };
  }

  @Post('auth/refresh')
  @HttpCode(HttpStatus.OK)
  @SkipThrottle()
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const raw = this.readRefreshCookie(req);

    try {
      const result = await this.authService.refresh(raw, {
        userAgent: req.headers['user-agent'] ?? null,
        ipAddress: req.ip ?? null,
      });
      this.setRefreshCookie(res, result.refreshToken);
      return { data: result.body };
    } catch (error) {
      this.clearRefreshCookie(res);
      throw error;
    }
  }

  @Post('auth/logout')
  @HttpCode(HttpStatus.OK)
  @SkipThrottle()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const raw = this.readRefreshCookie(req);
    await this.authService.logout(raw);
    this.clearRefreshCookie(res);
    return { data: { ok: true } };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @SkipThrottle()
  async me(@CurrentUser('userId') userId: string) {
    const user = await this.usersService.getActiveProfile(userId);
    return { data: user };
  }

  private readRefreshCookie(req: Request): string | undefined {
    const cookies = req.cookies as Record<string, string> | undefined;
    return cookies?.[REFRESH_COOKIE_NAME];
  }

  private setRefreshCookie(res: Response, token: string): void {
    const secure = this.authService.isCookieSecure();
    const maxAgeSeconds = this.authService.getRefreshTtlSeconds();
    res.cookie(
      REFRESH_COOKIE_NAME,
      token,
      buildRefreshCookieOptions(secure, maxAgeSeconds),
    );
  }

  private clearRefreshCookie(res: Response): void {
    const secure = this.authService.isCookieSecure();
    res.clearCookie(
      REFRESH_COOKIE_NAME,
      buildClearRefreshCookieOptions(secure),
    );
  }
}
