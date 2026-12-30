import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MembersModule } from '../members/members.module';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';

@Module({
  imports: [AuthModule, MembersModule],
  controllers: [ImportsController],
  providers: [ImportsService],
})
export class ImportsModule {}
