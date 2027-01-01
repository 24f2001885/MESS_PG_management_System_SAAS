import {
  Body,
  Controller,
  Delete,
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
import { KitchenService } from './kitchen.service';
import { MealsService } from './meals.service';

@Controller()
@UseGuards(AuthGuard)
export class MealsController {
  constructor(
    private readonly meals_service: MealsService,
    private readonly kitchen_service: KitchenService,
  ) {}

  @Get('businesses/:business_id/meal-plans')
  @UseGuards(MembershipGuard)
  async list_meal_plans(
    @Param('business_id') business_id: string,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.meals_service.list_meal_plans(business_id, req.auth!.user_id);
    return { data, meta: {} };
  }

  @Post('businesses/:business_id/meal-plans')
  @UseGuards(MembershipGuard)
  @require_permission('menu:write')
  @HttpCode(HttpStatus.CREATED)
  async create_meal_plan(
    @Param('business_id') business_id: string,
    @Body() body: unknown,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.meals_service.create_meal_plan(business_id, req.auth!.user_id, body);
    return { data, meta: {} };
  }

  @Post('businesses/:business_id/plan-subscriptions')
  @UseGuards(MembershipGuard)
  @require_permission('menu:write')
  @HttpCode(HttpStatus.CREATED)
  async create_plan_subscription(
    @Param('business_id') business_id: string,
    @Body() body: unknown,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.meals_service.create_plan_subscription(
      business_id,
      req.auth!.user_id,
      body,
    );
    return { data, meta: {} };
  }

  @Put('businesses/:business_id/properties/:property_id/meal-cutoffs')
  @UseGuards(MembershipGuard)
  @require_permission('menu:write')
  async put_meal_cutoffs(
    @Param('business_id') business_id: string,
    @Param('property_id') property_id: string,
    @Body() body: unknown,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.meals_service.put_meal_cutoffs(
      business_id,
      property_id,
      req.auth!.user_id,
      body,
    );
    return { data, meta: {} };
  }

  @Get('businesses/:business_id/properties/:property_id/menus')
  @UseGuards(MembershipGuard)
  async get_menus(
    @Param('business_id') business_id: string,
    @Param('property_id') property_id: string,
    @Query() query: unknown,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.meals_service.get_menus(
      business_id,
      property_id,
      req.auth!.user_id,
      query,
    );
    return { data, meta: {} };
  }

  @Put('businesses/:business_id/properties/:property_id/menus')
  @UseGuards(MembershipGuard)
  @require_permission('menu:write')
  async put_menu(
    @Param('business_id') business_id: string,
    @Param('property_id') property_id: string,
    @Body() body: unknown,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.meals_service.put_menu(
      business_id,
      property_id,
      req.auth!.user_id,
      body,
    );
    return { data, meta: {} };
  }

  @Post('businesses/:business_id/meal-closures')
  @UseGuards(MembershipGuard)
  @require_permission('menu:write')
  @HttpCode(HttpStatus.CREATED)
  async create_meal_closure(
    @Param('business_id') business_id: string,
    @Body() body: unknown,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.meals_service.create_meal_closure(business_id, req.auth!.user_id, body);
    return { data, meta: {} };
  }

  @Get('businesses/:business_id/kitchen-counts')
  @UseGuards(MembershipGuard)
  @require_permission('kitchen:read')
  async get_kitchen_counts(
    @Param('business_id') business_id: string,
    @Query() query: unknown,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.kitchen_service.get_kitchen_counts(
      business_id,
      req.auth!.user_id,
      query,
    );
    return { data, meta: {} };
  }

  @Get('businesses/:business_id/deliveries')
  @UseGuards(MembershipGuard)
  @require_permission('kitchen:read')
  async list_deliveries(
    @Param('business_id') business_id: string,
    @Query() query: unknown,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.kitchen_service.list_deliveries(business_id, req.auth!.user_id, query);
    return { data, meta: {} };
  }

  @Patch('businesses/:business_id/deliveries/:id')
  @UseGuards(MembershipGuard)
  @require_permission('delivery:write')
  async mark_delivered(
    @Param('business_id') business_id: string,
    @Param('id') delivery_id: string,
    @Body() body: unknown,
    @Req() req: TenantRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.kitchen_service.mark_delivered(
      business_id,
      delivery_id,
      req.auth!.user_id,
      body,
    );
    return { data, meta: {} };
  }

  @Get('memberships/:membership_id/meals')
  async get_member_meals(
    @Param('membership_id') membership_id: string,
    @Query() query: unknown,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.meals_service.get_member_meals(membership_id, req.auth!.user_id, query);
    return { data, meta: {} };
  }

  @Post('memberships/:membership_id/meal-skips')
  @HttpCode(HttpStatus.CREATED)
  async create_meal_skips(
    @Param('membership_id') membership_id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.meals_service.create_meal_skips(membership_id, req.auth!.user_id, body);
    return { data, meta: {} };
  }

  @Delete('memberships/:membership_id/meal-skips/:id')
  async cancel_meal_skip(
    @Param('membership_id') membership_id: string,
    @Param('id') skip_id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.meals_service.cancel_meal_skip(
      membership_id,
      skip_id,
      req.auth!.user_id,
    );
    return { data, meta: {} };
  }

  @Post('memberships/:membership_id/extra-orders')
  @HttpCode(HttpStatus.CREATED)
  async create_extra_order(
    @Param('membership_id') membership_id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.meals_service.create_extra_order(
      membership_id,
      req.auth!.user_id,
      body,
    );
    return { data, meta: {} };
  }

  @Delete('memberships/:membership_id/extra-orders/:id')
  async cancel_extra_order(
    @Param('membership_id') membership_id: string,
    @Param('id') order_id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiSuccess<unknown>> {
    const data = await this.meals_service.cancel_extra_order(
      membership_id,
      order_id,
      req.auth!.user_id,
    );
    return { data, meta: {} };
  }
}
