import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { InventoryModule } from '../inventory/inventory.module';
import {
  PurchaseOrdersController,
  SuppliersController,
} from './purchasing.controller';
import { PurchasingService } from './purchasing.service';

@Module({
  imports: [AuthModule, InventoryModule],
  controllers: [SuppliersController, PurchaseOrdersController],
  providers: [PurchasingService],
})
export class PurchasingModule {}
