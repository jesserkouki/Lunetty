import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UnauthorizedException,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { AuthenticatedRequest } from './auth.types';
import { AllowInitialPasswordChange } from './allow-initial-password-change.decorator';
import { AuthService } from './auth.service';
import { ClerkAuthService } from './clerk-auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import {
  RegistrationService,
  type SellerDocumentUploadFile,
} from './registration.service';
import { SellerPlansService } from '../plans/seller-plans.service';

@Controller('auth')
@ApiTags('Authentication')
@SkipThrottle()
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly clerkAuth: ClerkAuthService,
    private readonly registration: RegistrationService,
    private readonly sellerPlans: SellerPlansService,
  ) {}

  @Post('clerk/sync')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Synchronize the verified Clerk identity with an application user',
  })
  synchronizeClerkIdentity(
    @Headers('authorization') authorization?: string,
  ) {
    if (!authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Un jeton de session Clerk Bearer est obligatoire.');
    }
    return this.clerkAuth.synchronize(authorization.slice(7));
  }

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Start an e-mail registration' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['role', 'prenom', 'nom', 'email', 'telephone', 'password'],
      properties: {
        role: { type: 'string', enum: ['client', 'vendeur'] },
        prenom: { type: 'string', maxLength: 100 },
        nom: { type: 'string', maxLength: 100 },
        email: { type: 'string', format: 'email' },
        telephone: { type: 'string', maxLength: 30, example: '+21620123456' },
        password: { type: 'string', minLength: 12 },
      },
    },
  })
  register(@Body() body: unknown, @Req() request: Request) {
    return this.registration.startEmailRegistration(body, requestIp(request));
  }

  @Get('signup-config')
  @ApiOperation({ summary: 'Get public signup settings' })
  signupConfiguration() {
    return this.registration.signupConfiguration();
  }

  @Post('register/google')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start a Google registration with a verified e-mail' })
  startGoogleRegistration(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    if (!authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Un jeton Google Bearer est obligatoire.');
    }
    return this.registration.startGoogleRegistration(
      authorization.slice(7),
      body,
      requestIp(request),
    );
  }

  @Get('register/:registrationId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Resume an incomplete registration' })
  getRegistration(
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Headers('x-registration-token') token: string | undefined,
  ) {
    return this.registration.getRegistration(registrationId, token ?? '');
  }

  @Delete('register/:registrationId')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Cancel an incomplete registration draft' })
  cancelRegistration(
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Headers('x-registration-token') token: string | undefined,
  ) {
    return this.registration.cancelRegistration(registrationId, token ?? '');
  }

  @Get('register/:registrationId/offers')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'List active seller offers for an eligible seller signup' })
  sellerSignupOffers(
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Headers('x-registration-token') token: string | undefined,
  ) {
    return this.sellerPlans.signupOffers(registrationId, token ?? '');
  }

  @Put('register/:registrationId/offer')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Save the selected seller offer and add-ons to the signup draft' })
  selectSellerSignupOffer(
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Headers('x-registration-token') token: string | undefined,
    @Body() body: unknown,
  ) {
    return this.sellerPlans.selectSignupOffer(
      registrationId,
      token ?? '',
      body,
    );
  }

  @Post('register/:registrationId/continue')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Continue a registration without phone verification',
  })
  continueRegistration(
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Headers('x-registration-token') token: string | undefined,
    @Req() request: Request,
  ) {
    return this.registration.continueRegistration(
      registrationId,
      token ?? '',
      requestIp(request),
    );
  }

  @Post('register/:registrationId/phone')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  addRegistrationPhone(
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Headers('x-registration-token') token: string | undefined,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.registration.addPhone(
      registrationId,
      token ?? '',
      body,
      requestIp(request),
    );
  }

  @Post('register/:registrationId/verify-email')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  verifyRegistrationEmail(
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Headers('x-registration-token') token: string | undefined,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.registration.verifyEmail(
      registrationId,
      token ?? '',
      body,
      requestIp(request),
    );
  }

  @Post('register/:registrationId/verify-phone')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  verifyRegistrationPhone(
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Headers('x-registration-token') token: string | undefined,
    @Body() body: unknown,
  ) {
    return this.registration.verifyPhone(registrationId, token ?? '', body);
  }

  @Post('register/:registrationId/resend')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  resendRegistrationCode(
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Headers('x-registration-token') token: string | undefined,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.registration.resendCode(
      registrationId,
      token ?? '',
      body,
      requestIp(request),
    );
  }

  @Post('register/:registrationId/seller-application')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @UseInterceptors(
    FilesInterceptor('documents', 5, {
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_request, file, callback) => {
        if (
          !['application/pdf', 'image/jpeg', 'image/png'].includes(
            file.mimetype,
          )
        ) {
          callback(
            new BadRequestException('Seuls les justificatifs PDF, JPG ou PNG sont acceptés.'),
            false,
          );
          return;
        }
        callback(null, true);
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        nom_magasin: { type: 'string', maxLength: 160 },
        adresse_ligne_1: { type: 'string', maxLength: 255 },
        adresse_ville: { type: 'string', maxLength: 100 },
        adresse_region: { type: 'string', maxLength: 100 },
        adresse_code_postal: { type: 'string', maxLength: 20 },
        without_offer: { type: 'string', enum: ['true'] },
        documents: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiOperation({ summary: 'Create a vendor account and shop after required verification' })
  submitSellerApplication(
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Headers('x-registration-token') token: string | undefined,
    @Body() body: unknown,
    @UploadedFiles() files: SellerDocumentUploadFile[] | undefined,
  ) {
    return this.registration.submitSellerApplication(
      registrationId,
      token ?? '',
      body,
      files ?? [],
    );
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Log in and obtain an access token' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'password'],
      properties: {
        email: { type: 'string', format: 'email' },
        password: { type: 'string' },
      },
    },
  })
  login(@Body() body: unknown) {
    return this.authService.login(body);
  }

  @UseGuards(JwtAuthGuard)
  @Get('account-type')
  @AllowInitialPasswordChange()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Resolve the authenticated account portal from server data' })
  getAccountType(@Req() request: AuthenticatedRequest) {
    return this.authService.accountType(request.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Get('seller-offer')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the authenticated seller offer snapshot' })
  getSellerOffer(@Req() request: AuthenticatedRequest) {
    return this.sellerPlans.myOffer(request.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Get('seller-offers')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List active offers for the authenticated seller' })
  listSellerOffers(@Req() request: AuthenticatedRequest) {
    return this.sellerPlans.availableOffers(request.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Put('seller-offer')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Select an active seller offer' })
  selectSellerOffer(
    @Req() request: AuthenticatedRequest,
    @Body() input: unknown,
  ) {
    return this.sellerPlans.selectMyOffer(request.user.id, input);
  }

  @UseGuards(JwtAuthGuard)
  @Get('stores/:storeId/seller-offer')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the seller offer of a store the user belongs to' })
  getStoreSellerOffer(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.sellerPlans.storeOffer(request.user.id, storeId);
  }

  @UseGuards(JwtAuthGuard)
  @Put('stores/:storeId/seller-offer')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Select an offer for a store you own' })
  selectStoreSellerOffer(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: unknown,
  ) {
    return this.sellerPlans.selectStoreOffer(request.user.id, storeId, input);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  @ApiBearerAuth()
  @AllowInitialPasswordChange()
  @ApiOperation({ summary: 'Get the authenticated profile' })
  getProfile(@Req() request: AuthenticatedRequest) {
    return this.authService.getSafeUser(request.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('change-password')
  @Throttle({ default: { limit: 3, ttl: 900_000 } })
  @ApiBearerAuth()
  @AllowInitialPasswordChange()
  @ApiOperation({ summary: 'Change a temporary password' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['currentPassword', 'newPassword'],
      properties: {
        currentPassword: { type: 'string' },
        newPassword: { type: 'string', minLength: 12 },
      },
    },
  })
  changePassword(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.authService.changePassword(request.user.id, body);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update the authenticated profile' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        prenom: { type: 'string', maxLength: 100 },
        nom: { type: 'string', maxLength: 100 },
        nom_utilisateur: { type: 'string', maxLength: 50, nullable: true },
        telephone: { type: 'string', maxLength: 30, nullable: true },
        rib: { type: 'string', minLength: 20, maxLength: 20, pattern: '^[0-9]{20}$', nullable: true },
        url_image_profil: { type: 'string', maxLength: 2048, nullable: true },
        langue_preferee: { type: 'string', maxLength: 10 },
      },
    },
  })
  updateProfile(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.authService.updateProfile(request.user.id, body);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Deactivate the authenticated account' })
  deactivate(@Req() request: AuthenticatedRequest) {
    return this.authService.deactivate(request.user.id);
  }
}

function requestIp(request: Request) {
  return request.ip ?? request.socket.remoteAddress ?? 'unknown';
}
