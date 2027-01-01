import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { KitchenService } from './kitchen.service';
import { MealsController } from './meals.controller';
import { ClockService, MealsService, SystemClockService } from './meals.service';

@Module({
  imports: [AuthModule],
  controllers: [MealsController],
  providers: [
    { provide: ClockService, useClass: SystemClockService },
    MealsService,
    KitchenService,
  ],
  exports: [MealsService, KitchenService, ClockService],
})
export class MealsModule {}
