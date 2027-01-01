import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { ApiSuccess } from '@messmate/shared/types/health';
import { AuthGuard, type AuthenticatedRequest } from '../../common/guards/auth.guard';
import { TicketsService } from './tickets.service';

@Controller('tickets')
@UseGuards(AuthGuard)
export class TicketsController {
  constructor(private readonly tickets_service: TicketsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create_ticket(
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.tickets_service.create_ticket(req.auth!.user_id, body);
    return { data, meta: {} };
  }

  @Get()
  async list_tickets(
    @Query('business_id') business_id: string | undefined,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.tickets_service.list_tickets(
      req.auth!.user_id,
      req.auth!.is_platform_admin,
      business_id,
    );
    return { data, meta: {} };
  }

  @Post(':id/messages')
  @HttpCode(HttpStatus.CREATED)
  async add_message(
    @Param('id') ticket_id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.tickets_service.add_message(
      ticket_id,
      req.auth!.user_id,
      req.auth!.is_platform_admin,
      body,
    );
    return { data, meta: {} };
  }

  @Patch(':id')
  async update_status(
    @Param('id') ticket_id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.tickets_service.update_status(
      ticket_id,
      req.auth!.user_id,
      req.auth!.is_platform_admin,
      body,
    );
    return { data, meta: {} };
  }
}
