import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { ApiSuccess } from '@messmate/shared/types/health';
import { AuthGuard } from '../../common/guards/auth.guard';
import {
  MembershipGuard,
  require_permission,
  type TenantRequest,
} from '../../common/guards/membership.guard';
import { ImportsService } from './imports.service';

@Controller('businesses/:business_id/import-jobs')
@UseGuards(AuthGuard, MembershipGuard)
@require_permission('members:write')
export class ImportsController {
  constructor(private readonly imports_service: ImportsService) {}

  @Post()
  async create_import_job(
    @Param('business_id') business_id: string,
    @Req() req: TenantRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.imports_service.create_import_job(business_id, req.auth!.user_id, body);
    return { data, meta: {} };
  }

  @Get(':id')
  async get_import_job(
    @Param('business_id') business_id: string,
    @Param('id') job_id: string,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.imports_service.get_import_job(business_id, job_id, req.auth!.user_id);
    return { data, meta: {} };
  }

  @Patch(':id/rows/:row_id')
  async update_import_row(
    @Param('business_id') business_id: string,
    @Param('id') job_id: string,
    @Param('row_id') row_id: string,
    @Req() req: TenantRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.imports_service.update_import_row(
      business_id,
      job_id,
      row_id,
      req.auth!.user_id,
      body,
    );
    return { data, meta: {} };
  }

  @Post(':id/approvals')
  @HttpCode(HttpStatus.OK)
  async approve_import_job(
    @Param('business_id') business_id: string,
    @Param('id') job_id: string,
    @Req() req: TenantRequest,
    @Body() body: unknown,
  ): Promise<ApiSuccess<{ imported_count: number }>> {
    const data = await this.imports_service.approve_import_job(
      business_id,
      job_id,
      req.auth!.user_id,
      body,
    );
    return { data, meta: {} };
  }
}
