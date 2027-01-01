import { Injectable, UnauthorizedException, HttpException, HttpStatus } from '@nestjs/common';
import { otp_code_schema, phone_schema } from '@messmate/shared/schemas/p1';
import { z } from 'zod';
import { PrismaService } from '../../database/prisma.service';
import { ValkeyService } from '../../database/valkey.service';
import { OtpProvider } from '../../common/providers/otp.provider';
import {
  create_csrf_token,
  generate_otp_code,
  generate_refresh_token,
  hash_otp_code,
  hash_token,
  new_uuidv7,
  sign_access_jwt,
  verify_otp_hmac,
  verify_password,
} from '../../common/security/crypto.util';
import { parse_zod } from '../../common/validation/zod.util';

const OTP_TTL_SECONDS = 5 * 60;
const OTP_MAX_ATTEMPTS = 5;
const OTP_PHONE_LIMIT = 3;
const OTP_IP_LIMIT = 20;
const OTP_WINDOW_SECONDS = 15 * 60;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const otp_request_body_schema = z.object({
  phone: phone_schema,
});

const otp_session_body_schema = z.object({
  phone: phone_schema,
  code: otp_code_schema,
  device_name: z.string().trim().max(100).optional(),
  cookie_mode: z.boolean().optional(),
});

const password_session_body_schema = z.object({
  phone: phone_schema,
  password: z.string().min(1).max(128),
  device_name: z.string().trim().max(100).optional(),
  cookie_mode: z.boolean().optional(),
});

const token_refresh_body_schema = z.object({
  refresh_token: z.string().min(10).optional(),
  cookie_mode: z.boolean().optional(),
});

export interface PublicUser {
  id: string;
  phone: string;
  full_name: string;
  language: string;
  date_of_birth: string | null;
  is_platform_admin: boolean;
}

export interface SessionTokensResult {
  access_token: string;
  refresh_token: string;
  csrf_token?: string;
  session_id: string;
  user: PublicUser;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly valkey: ValkeyService,
    private readonly otp_provider: OtpProvider,
  ) {}

  private otp_secret(): string {
    return process.env.OTP_HMAC_SECRET ?? 'local-dev-otp-hmac-secret-change-in-prod';
  }

  private csrf_secret(): string {
    return process.env.CSRF_SECRET ?? 'local-dev-csrf-secret-change-in-prod';
  }

  private async enforce_otp_rate_limit(phone: string, client_ip: string): Promise<void> {
    const client = await this.valkey.get_connected_client();
    const phone_key = `rl:otp:phone:${phone}`;
    const ip_key = `rl:otp:ip:${client_ip}`;

    const phone_count = await client.incr(phone_key);
    if (phone_count === 1) {
      await client.expire(phone_key, OTP_WINDOW_SECONDS);
    }
    const ip_count = await client.incr(ip_key);
    if (ip_count === 1) {
      await client.expire(ip_key, OTP_WINDOW_SECONDS);
    }

    if (phone_count > OTP_PHONE_LIMIT || ip_count > OTP_IP_LIMIT) {
      throw new HttpException(
        {
          code: 'RATE_LIMITED',
          message: 'Too many OTP requests. Please wait 15 minutes and try again.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async request_otp(raw_body: unknown, client_ip: string): Promise<{ expires_in: number }> {
    const { phone } = parse_zod(otp_request_body_schema, raw_body);
    await this.enforce_otp_rate_limit(phone, client_ip);

    const code = generate_otp_code();
    const code_hash = hash_otp_code(phone, code, this.otp_secret());
    const expires_at = new Date(Date.now() + OTP_TTL_SECONDS * 1000);

    await this.prisma.otpRequest.create({
      data: {
        id: new_uuidv7(),
        phone,
        code_hash,
        expires_at,
      },
    });

    await this.otp_provider.send_otp(phone, code);
    return { expires_in: OTP_TTL_SECONDS };
  }

  async verify_otp_for_phone(phone: string, code: string): Promise<void> {
    const latest = await this.prisma.otpRequest.findFirst({
      where: {
        phone,
        consumed_at: null,
      },
      orderBy: { created_at: 'desc' },
    });

    if (!latest || latest.expires_at <= new Date()) {
      throw new UnauthorizedException({
        code: 'OTP_EXPIRED',
        message: 'OTP has expired. Request a new code.',
      });
    }

    if (latest.attempts >= OTP_MAX_ATTEMPTS) {
      throw new UnauthorizedException({
        code: 'OTP_LOCKED',
        message: 'Too many wrong OTP attempts. Request a new code.',
      });
    }

    const valid = verify_otp_hmac(phone, code, latest.code_hash, this.otp_secret());
    if (!valid) {
      await this.prisma.otpRequest.update({
        where: { id: latest.id },
        data: { attempts: { increment: 1 } },
      });
      throw new UnauthorizedException({
        code: 'OTP_INVALID',
        message: 'Invalid OTP code.',
        details: [{ attempts_remaining: Math.max(0, OTP_MAX_ATTEMPTS - (latest.attempts + 1)) }],
      });
    }

    await this.prisma.otpRequest.update({
      where: { id: latest.id },
      data: { consumed_at: new Date() },
    });
  }

  private to_public_user(user: {
    id: string;
    phone: string;
    full_name: string;
    language: string;
    date_of_birth: Date | null;
    is_platform_admin: boolean;
  }): PublicUser {
    return {
      id: user.id,
      phone: user.phone,
      full_name: user.full_name,
      language: user.language,
      date_of_birth: user.date_of_birth ? user.date_of_birth.toISOString().slice(0, 10) : null,
      is_platform_admin: user.is_platform_admin,
    };
  }

  private async issue_session(
    user: {
      id: string;
      phone: string;
      full_name: string;
      language: string;
      date_of_birth: Date | null;
      is_platform_admin: boolean;
    },
    device_name?: string,
    family_id?: string,
    cookie_mode?: boolean,
  ): Promise<SessionTokensResult> {
    const session_id = new_uuidv7();
    const refresh_token = generate_refresh_token();
    const refresh_token_hash = hash_token(refresh_token);

    await this.prisma.session.create({
      data: {
        id: session_id,
        user_id: user.id,
        refresh_token_hash,
        family_id: family_id ?? new_uuidv7(),
        device_name: device_name ?? null,
        expires_at: new Date(Date.now() + REFRESH_TTL_MS),
      },
    });

    const access_token = await sign_access_jwt({
      sub: user.id,
      sid: session_id,
      adm: user.is_platform_admin,
    });

    const csrf_token = cookie_mode ? create_csrf_token(session_id, this.csrf_secret()) : undefined;

    return {
      access_token,
      refresh_token,
      csrf_token,
      session_id,
      user: this.to_public_user(user),
    };
  }

  async create_otp_session(raw_body: unknown): Promise<SessionTokensResult> {
    const body = parse_zod(otp_session_body_schema, raw_body);
    await this.verify_otp_for_phone(body.phone, body.code);

    let user = await this.prisma.user.findUnique({ where: { phone: body.phone } });
    if (user && user.deleted_at !== null) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_DELETED',
        message: 'This account is scheduled for deletion.',
      });
    }

    if (!user) {
      user = await this.prisma.user.create({
        data: {
          id: new_uuidv7(),
          phone: body.phone,
          full_name: 'MessMate User',
          language: 'en',
        },
      });
    }

    return this.issue_session(user, body.device_name, undefined, body.cookie_mode);
  }

  async create_password_session(raw_body: unknown): Promise<SessionTokensResult> {
    const body = parse_zod(password_session_body_schema, raw_body);
    const user = await this.prisma.user.findUnique({ where: { phone: body.phone } });

    if (!user || user.deleted_at !== null || !user.password_hash) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid phone number or password.',
      });
    }

    const valid = await verify_password(user.password_hash, body.password);
    if (!valid) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid phone number or password.',
      });
    }

    return this.issue_session(user, body.device_name, undefined, body.cookie_mode);
  }

  async refresh_session(
    raw_body: unknown,
    cookie_refresh_token?: string,
  ): Promise<SessionTokensResult> {
    const body = parse_zod(token_refresh_body_schema, raw_body ?? {});
    const refresh_token = body.refresh_token ?? cookie_refresh_token;
    if (!refresh_token) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Refresh token is required.',
      });
    }

    const refresh_hash = hash_token(refresh_token);
    const existing = await this.prisma.session.findUnique({
      where: { refresh_token_hash: refresh_hash },
      include: { user: true },
    });

    if (!existing) {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token is invalid.',
      });
    }

    if (existing.revoked_at !== null) {
      // Reuse of a rotated refresh token compromises the family: revoke all sessions in family.
      await this.prisma.session.updateMany({
        where: { family_id: existing.family_id, revoked_at: null },
        data: { revoked_at: new Date() },
      });
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_REUSED',
        message: 'Session revoked for security. Please sign in again.',
      });
    }

    if (existing.expires_at <= new Date() || existing.user.deleted_at !== null) {
      throw new UnauthorizedException({
        code: 'SESSION_EXPIRED',
        message: 'Session expired. Please sign in again.',
      });
    }

    await this.prisma.session.update({
      where: { id: existing.id },
      data: { revoked_at: new Date() },
    });

    return this.issue_session(
      existing.user,
      existing.device_name ?? undefined,
      existing.family_id,
      body.cookie_mode ?? Boolean(cookie_refresh_token),
    );
  }

  async revoke_session(session_id: string): Promise<void> {
    const session = await this.prisma.session.findUnique({
      where: { id: session_id },
      select: { id: true, user_id: true },
    });
    if (!session) {
      return;
    }

    await this.prisma.session.updateMany({
      where: { id: session_id, revoked_at: null },
      data: { revoked_at: new Date() },
    });

    const active_count = await this.prisma.session.count({
      where: {
        user_id: session.user_id,
        revoked_at: null,
        expires_at: { gt: new Date() },
      },
    });
    if (active_count === 0) {
      await this.prisma.deviceToken.deleteMany({
        where: { user_id: session.user_id },
      });
    }
  }
}
