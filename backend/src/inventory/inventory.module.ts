import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import {
  InventoryController,
  PublicStoreCatalogueController,
} from './inventory.controller';
import { InventoryService } from './inventory.service';
import { InventoryCsvService } from './inventory-csv.service';
import { ReferenceScanService } from './reference-scan.service';
import { StockService } from './stock.service';

@Module({
  imports: [AuthModule, CatalogueModule],
  controllers: [InventoryController, PublicStoreCatalogueController],
  providers: [InventoryService, InventoryCsvService, ReferenceScanService, StockService],
  exports: [InventoryService, StockService],
})
export class InventoryModule {}
