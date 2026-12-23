import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthenticatedRequest } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PaginationDto } from '../common/dto/pagination.dto';
import { ConfirmCounterOrderRegularizationDto } from './dto/confirm-counter-order-regularization.dto';
import { ConfirmInvoiceIssueDto } from './dto/confirm-invoice-issue.dto';
import { CreateCreditNoteDto } from './dto/create-credit-note.dto';
import { UpdateBillingProfileDto } from './dto/update-billing-profile.dto';
import { ValidateBillingProfileDto } from './dto/validate-billing-profile.dto';
import { InvoicingService } from './invoicing.service';

@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@ApiTags('Counter Invoices')
@Controller('stores/:storeId/invoices')
export class InvoicingController {
  constructor(private readonly invoicing: InvoicingService) {}

  @Get('billing-profile')
  @ApiOperation({
    summary: 'Get the store fiscal billing profile (owner only)',
  })
  getBillingProfile(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
  ) {
    return this.invoicing.getBillingProfile(user.id, storeId);
  }

  @Patch('billing-profile')
  @ApiOperation({ summary: 'Update store fiscal settings (owner only)' })
  updateBillingProfile(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() input: UpdateBillingProfileDto,
  ) {
    return this.invoicing.updateBillingProfile(user.id, storeId, input);
  }

  @Post('billing-profile/validate')
  @ApiOperation({
    summary: 'Mark the fiscal configuration as accountant-validated',
  })
  validateBillingProfile(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() input: ValidateBillingProfileDto,
  ) {
    return this.invoicing.validateBillingProfile(user.id, storeId, input);
  }

  @Get()
  @ApiOperation({ summary: 'List counter invoices for this store' })
  list(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.invoicing.listInvoices(user.id, storeId, pagination);
  }

  @Get('orders-awaiting-issue')
  @ApiOperation({
    summary:
      'List completed counter orders without an invoice in the current mode',
  })
  listOrdersAwaitingInvoice(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.invoicing.listOrdersAwaitingInvoice(
      user.id,
      storeId,
      pagination,
    );
  }

  @Get('orders/:orderId/regularization-preview')
  @ApiOperation({
    summary: 'Preview an owner-only fiscal regularization for a counter order',
  })
  previewRegularization(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.invoicing.previewCounterOrderRegularization(
      user.id,
      storeId,
      orderId,
    );
  }

  @Post('orders/:orderId/regularize')
  @ApiOperation({
    summary: 'Confirm an owner-only fiscal regularization for a counter order',
  })
  regularize(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() input: ConfirmCounterOrderRegularizationDto,
  ) {
    return this.invoicing.confirmCounterOrderRegularization(
      user.id,
      storeId,
      orderId,
      input,
    );
  }

  @Get('orders/:orderId/preview')
  @ApiOperation({
    summary: 'Preview an invoice before explicit counter-sale issuance',
  })
  previewInvoice(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.invoicing.previewInvoice(user.id, storeId, orderId);
  }

  @Post('orders/:orderId/issue')
  @ApiOperation({ summary: 'Issue the counter invoice at customer handover' })
  issue(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() input: ConfirmInvoiceIssueDto,
  ) {
    return this.invoicing.issueInvoice(user.id, storeId, orderId, input);
  }

  @Get('orders/:orderId')
  @ApiOperation({ summary: 'Get the invoice for a counter order' })
  getForOrder(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.invoicing.getInvoiceForOrder(user.id, storeId, orderId);
  }

  @Get(':invoiceId')
  @ApiOperation({ summary: 'Get a counter invoice and its credit notes' })
  get(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
  ) {
    return this.invoicing.getInvoice(user.id, storeId, invoiceId);
  }

  @Get('credit-notes/:creditNoteId/pdf')
  @ApiOperation({ summary: 'Download an immutable credit-note PDF' })
  async downloadCreditNotePdf(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('creditNoteId', ParseUUIDPipe) creditNoteId: string,
    @Res() response: Response,
  ) {
    const pdf = await this.invoicing.getCreditNotePdf(
      user.id,
      storeId,
      creditNoteId,
    );
    response
      .setHeader('Content-Type', 'application/pdf')
      .setHeader(
        'Content-Disposition',
        `attachment; filename="${pdf.filename}"`,
      )
      .setHeader('Content-Length', pdf.bytes.length)
      .send(pdf.bytes);
  }

  @Get(':invoiceId/pdf')
  @ApiOperation({ summary: 'Download an immutable invoice PDF' })
  async downloadPdf(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
    @Res() response: Response,
  ) {
    const pdf = await this.invoicing.getInvoicePdf(user.id, storeId, invoiceId);
    response
      .setHeader('Content-Type', 'application/pdf')
      .setHeader(
        'Content-Disposition',
        `attachment; filename="${pdf.filename}"`,
      )
      .setHeader('Content-Length', pdf.bytes.length)
      .send(pdf.bytes);
  }

  @Post(':invoiceId/credit-notes')
  @ApiOperation({ summary: 'Create a full or partial credit note' })
  createCreditNote(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
    @Body() input: CreateCreditNoteDto,
  ) {
    return this.invoicing.createCreditNote(user.id, storeId, invoiceId, input);
  }
}
