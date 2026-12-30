import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { ApiSuccess } from '@messmate/shared/types/health';
import type { Response } from 'express';
import { AuthGuard, type AuthenticatedRequest } from '../../common/guards/auth.guard';
import { parse_cookies } from '../../common/security/crypto.util';
import { AuthService, type SessionTokensResult } from './auth.service';

const COOKIE_SECURE = process.env.NODE_ENV === 'production';

function attach_auth_cookies(res: Response, session: SessionTokensResult): void {
  res.cookie('mm_access', session.access_token, {
    httpOnly: true,
    secure: COOKIE_SECURE,
    sameSite: 'lax',
    path: '/',
    maxAge: 15 * 60 * 1000,
  });
  res.cookie('mm_refresh', session.refresh_token, {
    httpOnly: true,
    secure: COOKIE_SECURE,
    sameSite: 'lax',
    path: '/api/v1/auth',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
  if (session.csrf_token) {
    res.cookie('mm_csrf', session.csrf_token, {
      httpOnly: false,
      secure: COOKIE_SECURE,
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
  }
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth_service: AuthService) {}

  @Post('otp-requests')
  @HttpCode(HttpStatus.OK)
  async request_otp(
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiSuccess<{ expires_in: number }>> {
    const client_ip = req.ip ?? 'unknown';
    const data = await this.auth_service.request_otp(body, client_ip);
    return { data, meta: {} };
  }

  @Post('sessions')
  @HttpCode(HttpStatus.CREATED)
  async create_session(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ApiSuccess<Omit<SessionTokensResult, 'session_id'>>> {
    const result = await this.auth_service.create_otp_session(body);
    if (result.csrf_token) {
      attach_auth_cookies(res, result);
    }
    const { session_id: _sid, ...public_result } = result;
    return { data: public_result, meta: {} };
  }

  @Post('password-sessions')
  @HttpCode(HttpStatus.CREATED)
  async create_password_session(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ApiSuccess<Omit<SessionTokensResult, 'session_id'>>> {
    const result = await this.auth_service.create_password_session(body);
    if (result.csrf_token) {
      attach_auth_cookies(res, result);
    }
    const { session_id: _sid, ...public_result } = result;
    return { data: public_result, meta: {} };
  }

  @Post('token-refreshes')
  @HttpCode(HttpStatus.OK)
  async refresh_token(
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ApiSuccess<Omit<SessionTokensResult, 'session_id'>>> {
    const cookies = parse_cookies(req.headers.cookie);
    const result = await this.auth_service.refresh_session(body, cookies.mm_refresh);
    if (result.csrf_token) {
      attach_auth_cookies(res, result);
    }
    const { session_id: _sid, ...public_result } = result;
    return { data: public_result, meta: {} };
  }

  @Delete('sessions/current')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async revoke_current_session(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    if (req.auth) {
      await this.auth_service.revoke_session(req.auth.session_id);
    }
    res.clearCookie('mm_access', { path: '/' });
    res.clearCookie('mm_refresh', { path: '/api/v1/auth' });
    res.clearCookie('mm_csrf', { path: '/' });
  }
}
