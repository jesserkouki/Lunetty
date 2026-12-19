import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { SellerDashboardController } from './seller-dashboard.controller';
import { SellerDashboardService } from './seller-dashboard.service';

@Module({
  imports: [AuthModule],
  controllers: [AnalyticsController, SellerDashboardController],
  providers: [AnalyticsService, SellerDashboardService],
  exports: [AnalyticsService, SellerDashboardService],
})

export class AnalyticsModule {}
