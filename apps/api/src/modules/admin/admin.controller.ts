import { Body, Controller, Get, Param, Patch, Query, Req, UseGuards } from '@nestjs/common';
import type { ApiSuccess } from '@messmate/shared/types/health';
import { AdminGuard } from '../../common/guards/admin.guard';
import { AuthGuard, type AuthenticatedRequest } from '../../common/guards/auth.guard';
import { AdminService } from './admin.service';

@Controller('admin')
@UseGuards(AuthGuard, AdminGuard)
export class AdminController {
  constructor(private readonly admin_service: AdminService) {}

  @Get('businesses')
  async list_businesses(
    @Req() req: AuthenticatedRequest,
    @Query('verification_status') verification_status?: string,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.admin_service.list_businesses(req.auth!.user_id, verification_status);
    return { data, meta: {} };
  }

  @Patch('businesses/:id')
  async update_business(
    @Param('id') business_id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.admin_service.update_business(req.auth!.user_id, business_id, body);
    return { data, meta: {} };
  }

  @Patch('users/:id/phone')
  async change_user_phone(
    @Param('id') user_id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.admin_service.change_user_phone(req.auth!.user_id, user_id, body);
    return { data, meta: {} };
  }

  @Get('audit-logs')
  async list_audit_logs(
    @Req() req: AuthenticatedRequest,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.admin_service.list_audit_logs(req.auth!.user_id, { cursor, limit });
    return { data, meta: {} };
  }
}
