import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { ApiSuccess } from '@messmate/shared/types/health';
import { AuthGuard, type AuthenticatedRequest } from '../../common/guards/auth.guard';
import {
  MembershipGuard,
  require_permission,
  type TenantRequest,
} from '../../common/guards/membership.guard';
import { BusinessesService } from './businesses.service';

@Controller('businesses')
@UseGuards(AuthGuard)
export class BusinessesController {
  constructor(private readonly businesses_service: BusinessesService) {}

  @Post()
  async create_business(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.businesses_service.create_business(req.auth!.user_id, body);
    return { data, meta: {} };
  }

  @Get(':business_id')
  @UseGuards(MembershipGuard)
  async get_business(
    @Param('business_id') business_id: string,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.businesses_service.get_business(business_id, req.auth!.user_id);
    return { data, meta: {} };
  }

  @Patch(':business_id')
  @UseGuards(MembershipGuard)
  async update_business(
    @Param('business_id') business_id: string,
    @Req() req: TenantRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.businesses_service.update_business(
      business_id,
      req.auth!.user_id,
      req.membership!.role,
      body,
    );
    return { data, meta: {} };
  }

  @Get(':business_id/properties')
  @UseGuards(MembershipGuard)
  async list_properties(
    @Param('business_id') business_id: string,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.businesses_service.list_properties(business_id, req.auth!.user_id);
    return { data, meta: {} };
  }

  @Post(':business_id/properties')
  @UseGuards(MembershipGuard)
  @require_permission('members:write')
  async create_property(
    @Param('business_id') business_id: string,
    @Req() req: TenantRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.businesses_service.create_property(
      business_id,
      req.auth!.user_id,
      body,
    );
    return { data, meta: {} };
  }
}
