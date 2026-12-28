import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import {
  AfterSalesController,
  AfterSalesPublicController,
} from './after-sales.controller';
import { AfterSalesService } from './after-sales.service';

@Module({
  imports: [AuthModule],
  controllers: [AfterSalesController, AfterSalesPublicController],
  providers: [AfterSalesService],
  exports: [AfterSalesService],
})
export class AfterSalesModule {}
