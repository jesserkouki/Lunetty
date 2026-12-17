import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PlatformAdminGuard } from '../auth/platform-admin.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SellerPlansService } from '../plans/seller-plans.service';
import { VendorApplicationsService } from '../auth/vendor-applications.service';

@UseGuards(JwtAuthGuard, PlatformAdminGuard)
@ApiBearerAuth()
@ApiTags('Seller administration')
@Controller('admin')
export class SellerAdminController {
  constructor(
    private readonly sellerPlans: SellerPlansService,
    private readonly vendorApplications: VendorApplicationsService,
  ) {}

  @Get('seller-offers')
  @ApiOperation({ summary: 'List configurable seller offers' })
  sellerOffers() {
    return this.sellerPlans.listAdminPlans();
  }

  @Post('seller-offers')
  @ApiOperation({ summary: 'Create a seller offer' })
  createSellerOffer(@Body() input: unknown) {
    return this.sellerPlans.createPlan(input);
  }

  @Patch('seller-offers/:offerId')
  @ApiOperation({ summary: 'Edit a seller offer and its optional add-ons' })
  updateSellerOffer(
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Body() input: unknown,
  ) {
    return this.sellerPlans.updatePlan(offerId, input);
  }

  @Patch('seller-offers/:offerId/status')
  @ApiOperation({ summary: 'Activate or deactivate a seller offer' })
  setSellerOfferStatus(
    @Param('offerId', ParseUUIDPipe) offerId: string,
    @Body() input: unknown,
  ) {
    return this.sellerPlans.setPlanStatus(
      offerId,
      isRecord(input) ? input.status : undefined,
    );
  }

  @Post('seller-offers/:offerId/archive')
  @ApiOperation({ summary: 'Archive a seller offer without deleting it' })
  archiveSellerOffer(@Param('offerId', ParseUUIDPipe) offerId: string) {
    return this.sellerPlans.archivePlan(offerId);
  }

  @Get('vendor-applications')
  @ApiOperation({ summary: 'List pending seller applications and offer snapshots' })
  vendorApplicationsList() {
    return this.vendorApplications.list();
  }

  @Get('vendor-applications/:applicationId/documents/:documentId')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Read a private seller application document' })
  async vendorApplicationDocument(
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    const file = await this.vendorApplications.getDocument(
      applicationId,
      documentId,
    );
    return new StreamableFile(file.stream, {
      type: file.contentType,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    });
  }

  @Patch('vendor-applications/:applicationId')
  @ApiOperation({ summary: 'Approve or reject a seller application' })
  reviewVendorApplication(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
    @Body() input: unknown,
  ) {
    return this.vendorApplications.review(user.id, applicationId, input);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
