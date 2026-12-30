import { Module } from '@nestjs/common';
import { create_storage_provider, StorageProvider } from '../../common/providers/storage.provider';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { MembersController } from './members.controller';
import { MembersService } from './members.service';

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [MembersController],
  providers: [
    MembersService,
    {
      provide: StorageProvider,
      useFactory: create_storage_provider,
    },
  ],
  exports: [MembersService, StorageProvider],
})
export class MembersModule {}
