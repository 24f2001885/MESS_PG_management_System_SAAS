import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedRequest } from './auth.guard';

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.auth?.is_platform_admin) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Platform admin access is required.',
      });
    }
    return true;
  }
}
