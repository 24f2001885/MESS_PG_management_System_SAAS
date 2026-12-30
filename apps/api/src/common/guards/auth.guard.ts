import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { parse_cors_origins } from '../../config/env.schema';
import { PrismaService } from '../../database/prisma.service';
import type { RequestWithId } from '../middleware/request-id.middleware';
import { parse_cookies, verify_access_jwt, verify_csrf_token } from '../security/crypto.util';

export interface AuthContext {
  user_id: string;
  session_id: string;
  is_platform_admin: boolean;
  auth_mode: 'bearer' | 'cookie';
}

export interface AuthenticatedRequest extends RequestWithId {
  auth?: AuthContext;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const auth_header = req.headers.authorization;
    const cookies = parse_cookies(req.headers.cookie);

    let token: string | undefined;
    let auth_mode: 'bearer' | 'cookie' = 'bearer';

    if (typeof auth_header === 'string' && auth_header.startsWith('Bearer ')) {
      token = auth_header.slice('Bearer '.length).trim();
      auth_mode = 'bearer';
    } else if (typeof cookies.mm_access === 'string' && cookies.mm_access.length > 0) {
      token = cookies.mm_access;
      auth_mode = 'cookie';
    }

    if (!token) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Sign in to continue.',
      });
    }

    let claims;
    try {
      claims = await verify_access_jwt(token);
    } catch {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Session is invalid or expired.',
      });
    }

    if (auth_mode === 'cookie' && MUTATING_METHODS.has(req.method.toUpperCase())) {
      const origin = req.headers.origin;
      const allowed_origins = parse_cors_origins(process.env.CORS_ORIGINS ?? '');
      if (origin && allowed_origins.length > 0 && !allowed_origins.includes(origin)) {
        throw new ForbiddenException({
          code: 'CSRF_ORIGIN_MISMATCH',
          message: 'Origin is not allowed.',
        });
      }

      const csrf_header = req.headers['x-csrf-token'];
      const csrf_cookie = cookies.mm_csrf;
      const header_val = Array.isArray(csrf_header) ? csrf_header[0] : csrf_header;
      const secret = process.env.CSRF_SECRET ?? 'local-dev-csrf-secret-change-in-prod';

      if (
        !header_val ||
        !csrf_cookie ||
        header_val !== csrf_cookie ||
        !verify_csrf_token(claims.sid, header_val, secret)
      ) {
        throw new ForbiddenException({
          code: 'CSRF_INVALID',
          message: 'Invalid or missing CSRF token.',
        });
      }
    }

    const user = await this.prisma.user.findUnique({
      where: { id: claims.sub },
      select: { id: true, is_platform_admin: true, deleted_at: true },
    });

    if (!user || user.deleted_at !== null) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Account is unavailable.',
      });
    }

    const session = await this.prisma.session.findUnique({
      where: { id: claims.sid },
      select: { id: true, revoked_at: true, expires_at: true },
    });

    if (!session || session.revoked_at !== null || session.expires_at <= new Date()) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Session has been revoked or expired.',
      });
    }

    req.auth = {
      user_id: user.id,
      session_id: session.id,
      is_platform_admin: user.is_platform_admin,
      auth_mode,
    };

    return true;
  }
}
