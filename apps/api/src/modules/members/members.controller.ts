import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { ApiSuccess } from '@messmate/shared/types/health';
import { AuthGuard, type AuthenticatedRequest } from '../../common/guards/auth.guard';
import {
  MembershipGuard,
  require_permission,
  type TenantRequest,
} from '../../common/guards/membership.guard';
import { MembersService } from './members.service';

@Controller()
export class MembersController {
  constructor(private readonly members_service: MembersService) {}

  @Post('businesses/:business_id/invites')
  @UseGuards(AuthGuard, MembershipGuard)
  @require_permission('members:write')
  async create_invite(
    @Param('business_id') business_id: string,
    @Req() req: TenantRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<{ membership_id: string; invite_url: string }>> {
    const data = await this.members_service.create_invite(business_id, req.auth!.user_id, body);
    return { data, meta: {} };
  }

  @Post('invites/:membership_id/acceptances')
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  async accept_invite(
    @Param('membership_id') membership_id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.members_service.accept_invite(membership_id, req.auth!.user_id);
    return { data, meta: {} };
  }

  @Post('join-requests')
  @UseGuards(AuthGuard)
  async create_join_request(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.members_service.create_join_request(req.auth!.user_id, body);
    return { data, meta: {} };
  }

  @Get('businesses/:business_id/memberships')
  @UseGuards(AuthGuard, MembershipGuard)
  async list_memberships(
    @Param('business_id') business_id: string,
    @Req() req: TenantRequest,
    @Query('status') status?: string,
    @Query('role') role?: string,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.members_service.list_memberships(
      business_id,
      req.auth!.user_id,
      req.membership!.role,
      { status, role },
    );
    return { data, meta: {} };
  }

  @Patch('businesses/:business_id/memberships/:id')
  @UseGuards(AuthGuard, MembershipGuard)
  @require_permission('members:write')
  async update_membership(
    @Param('business_id') business_id: string,
    @Param('id') membership_id: string,
    @Req() req: TenantRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.members_service.update_membership(
      business_id,
      membership_id,
      req.auth!.user_id,
      body,
    );
    return { data, meta: {} };
  }

  @Post('businesses/:business_id/uploads')
  @UseGuards(AuthGuard, MembershipGuard)
  @require_permission('members:write')
  async create_upload(
    @Param('business_id') business_id: string,
    @Body() body: unknown,
  ): Promise<ApiSuccess<{ upload_url: string; s3_key: string }>> {
    const data = await this.members_service.create_upload_url(business_id, body);
    return { data, meta: {} };
  }

  @Put('dev-uploads/:key')
  @HttpCode(HttpStatus.OK)
  async dev_upload(
    @Param('key') key: string,
    @Query('expires') expires: string,
    @Query('sig') sig: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiSuccess<{ s3_key: string }>> {
    const buf = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === 'string' ? req.body : '', 'utf8');
    const data = await this.members_service.handle_dev_upload(key, expires, sig, buf);
    return { data, meta: {} };
  }
}
