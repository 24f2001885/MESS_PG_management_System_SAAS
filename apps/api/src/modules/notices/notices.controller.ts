import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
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
import { NoticesService } from './notices.service';

@Controller()
@UseGuards(AuthGuard)
export class NoticesController {
  constructor(private readonly notices_service: NoticesService) {}

  @Post('businesses/:business_id/notices')
  @UseGuards(MembershipGuard)
  @require_permission('members:write')
  @HttpCode(HttpStatus.CREATED)
  async create_notice(
    @Param('business_id') business_id: string,
    @Body() body: unknown,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.notices_service.create_notice(business_id, req.auth!.user_id, body);
    return { data, meta: {} };
  }

  @Get('businesses/:business_id/notices')
  @UseGuards(MembershipGuard)
  async list_notices(
    @Param('business_id') business_id: string,
    @Query('property_id') property_id: string | undefined,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.notices_service.list_notices(
      business_id,
      req.auth!.user_id,
      req.membership!,
      property_id,
    );
    return { data, meta: {} };
  }

  @Post('users/me/device-tokens')
  @HttpCode(HttpStatus.OK)
  async register_device_token(
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.notices_service.upsert_device_token(req.auth!.user_id, body);
    return { data, meta: {} };
  }
}
