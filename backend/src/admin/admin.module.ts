import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ProductsCacheModule } from '../products/products-cache.module';
import { AdminController, PublicClickController } from './admin.controller';
import { AdminService } from './admin.service';
import { SellerAdminController } from './seller-admin.controller';
import { PlatformAdminGuard } from '../auth/platform-admin.guard';

@Module({
  imports: [AuthModule, ProductsCacheModule],
  controllers: [AdminController, PublicClickController, SellerAdminController],
  providers: [AdminService, PlatformAdminGuard],
  exports: [AdminService],
})
export class AdminModule {}
