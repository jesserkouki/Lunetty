import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ProductsCacheModule } from '../products/products-cache.module';
import { StoresController } from './stores.controller';
import { StoresService } from './stores.service';
import { StoreLocationsController } from './store-locations.controller';
import { StoreLocationsService } from './store-locations.service';
import {
  ManagedStoreListingsController,
  StoreListingsController,
} from './store-listings.controller';
import { StoreListingsService } from './store-listings.service';
import { RneVerificationService } from './rne-verification.service';
import { StorefrontProductsController } from './storefront-products.controller';
import { StorefrontProductsService } from './storefront-products.service';

@Module({
  imports: [AuthModule, ProductsCacheModule],
  controllers: [
    StoresController,
    StoreLocationsController,
    StoreListingsController,
    ManagedStoreListingsController,
    StorefrontProductsController,
  ],
  providers: [
    StoresService,
    StoreLocationsService,
    StoreListingsService,
    RneVerificationService,
    StorefrontProductsService,
  ],
  exports: [StoresService, StoreLocationsService, StoreListingsService],
})
export class StoresModule {}
