import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AfterSalesModule } from '../after-sales/after-sales.module';
import { InventoryModule } from '../inventory/inventory.module';
import { ClientsMagasinModule } from '../clients-magasin/clients-magasin.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { StoreOrdersController } from './store-orders.controller';
import { StoreOrdersService } from './store-orders.service';

@Module({
  imports: [AuthModule, InventoryModule, ClientsMagasinModule, AfterSalesModule],
  controllers: [OrdersController, StoreOrdersController],
  providers: [OrdersService, StoreOrdersService],
  exports: [OrdersService, StoreOrdersService],
})
export class OrdersModule {}
