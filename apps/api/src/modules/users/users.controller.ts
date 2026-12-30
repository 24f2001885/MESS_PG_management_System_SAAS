import { Body, Controller, Delete, Get, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { ApiSuccess } from '@messmate/shared/types/health';
import { AuthGuard, type AuthenticatedRequest } from '../../common/guards/auth.guard';
import { UsersService } from './users.service';

@Controller('users/me')
@UseGuards(AuthGuard)
export class UsersController {
  constructor(private readonly users_service: UsersService) {}

  @Get()
  async get_me(@Req() req: AuthenticatedRequest): Promise<ApiSuccess<unknown>> {
    const data = await this.users_service.get_me(req.auth!.user_id);
    return { data, meta: {} };
  }

  @Patch()
  async update_me(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.users_service.update_me(req.auth!.user_id, body);
    return { data, meta: {} };
  }

  @Delete()
  async delete_me(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<{ deletion_due_on: string }>> {
    const data = await this.users_service.delete_me(req.auth!.user_id, body);
    return { data, meta: {} };
  }

  @Post('consents')
  async grant_consent(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.users_service.grant_consent(req.auth!.user_id, body);
    return { data, meta: {} };
  }

  @Delete('consents')
  async withdraw_consent(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.users_service.withdraw_consent(req.auth!.user_id, body);
    return { data, meta: {} };
  }
}
