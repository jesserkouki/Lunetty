import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { createObserveModule } from '@nestjs/observe';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { SocialModule } from './social/social.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { NotificationsModule } from './notifications/notifications.module';
import { FavouritesModule } from './favourites/favourites.module';
import { PaymentsModule } from './payments/payments.module';
import { OrdersModule } from './orders/orders.module';
import { CustomersModule } from './customers/customers.module';
import { ClientsMagasinModule } from './clients-magasin/clients-magasin.module';
import { InventoryModule } from './inventory/inventory.module';
import { ProductsModule } from './products/products.module';
import { MembershipsModule } from './memberships/memberships.module';
import { StoresModule } from './stores/stores.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { CommonModule } from './common/common.module';

import { AppointmentsModule } from './appointments/appointments.module';
import { ReviewsModule } from './reviews/reviews.module';
import { AdminModule } from './admin/admin.module';
import { VirtualTryOnModule } from './virtual-try-on/virtual-try-on.module';
import { AuditModule } from './audit/audit.module';
import { FrameAdvisorModule } from './frame-advisor/frame-advisor.module';
import { OpticianAssistantModule } from './optician-assistant/optician-assistant.module';
import { ChatModule } from './chat/chat.module';
import { ApiExceptionFilter } from './common/api-exception.filter';
import { PurchasingModule } from './purchasing/purchasing.module';
import { InvoicingModule } from './invoicing/invoicing.module';
import { AfterSalesModule } from './after-sales/after-sales.module';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'backend',
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    SocialModule,
    AnalyticsModule,
    NotificationsModule,
    FavouritesModule,
    PaymentsModule,
    OrdersModule,
    CustomersModule,
    ClientsMagasinModule,
    InventoryModule,
    ProductsModule,
    MembershipsModule,
    StoresModule,
    UsersModule,
    AuthModule,
    CommonModule,

    AppointmentsModule,
    ReviewsModule,
    AdminModule,
    VirtualTryOnModule,
    AuditModule,
    FrameAdvisorModule,
    OpticianAssistantModule,
    ChatModule,
    PurchasingModule,
    InvoicingModule,
    AfterSalesModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
export class AppModule {}
