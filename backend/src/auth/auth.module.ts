import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { ClerkAuthService } from './clerk-auth.service';
import { ClerkIdentityService } from './clerk-identity.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { JwtTokenService } from './jwt-token.service';
import { PasswordHasher } from './password-hasher.service';
import { RegistrationService } from './registration.service';
import { SuperAdminGuard } from './super-admin.guard';
import { VerificationDeliveryService } from './verification-delivery.service';
import { VendorApplicationsService } from './vendor-applications.service';
import { SellerPlansService } from '../plans/seller-plans.service';

@Module({
  imports: [PrismaModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    ClerkAuthService,
    ClerkIdentityService,
    RegistrationService,
    JwtTokenService,
    PasswordHasher,
    VerificationDeliveryService,
    VendorApplicationsService,
    SellerPlansService,
    JwtAuthGuard,
    SuperAdminGuard,
  ],
  exports: [
    AuthService,
    ClerkIdentityService,
    JwtAuthGuard,
    JwtTokenService,
    PasswordHasher,
    SuperAdminGuard,
    VendorApplicationsService,
    SellerPlansService,
  ],
})
export class AuthModule {}
