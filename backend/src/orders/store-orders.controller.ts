import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PaginationDto } from '../common/dto/pagination.dto';
import { StoreOrdersQueryDto } from './dto/store-orders-query.dto';
import { UpdateStoreOrderStatusDto } from './dto/update-store-order-status.dto';
import { StoreOrdersService } from './store-orders.service';
import { CreateCounterOrderDto } from './dto/create-counter-order.dto';
import { RecordCounterPaymentDto } from './dto/record-counter-payment.dto';
import { CreateCounterRefundDto } from './dto/create-counter-refund.dto';
import { AcceptOrderDto } from './dto/accept-order.dto';
import { UpdatePrescriptionWarningSettingsDto } from './dto/update-prescription-warning-settings.dto';

@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@ApiTags('Store Orders')
@Controller('stores/:storeId/orders')
export class StoreOrdersController {
  constructor(private readonly orders: StoreOrdersService) {}

  @Post()
  @ApiOperation({ summary: 'Create a confirmed order for a store customer' })
  createCounterOrder(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() input: CreateCounterOrderDto,
  ) {
    return this.orders.createCounterOrder(user.id, storeId, input);
  }

  @Get()
  @ApiOperation({ summary: 'List this store’s orders with filters and pagination' })
  list(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() query: StoreOrdersQueryDto,
  ) {
    return this.orders.list(user.id, storeId, query, query);
  }

  @Get('profile')
  @ApiOperation({
    summary: 'List order summaries for the shop owner’s public profile',
  })
  listForSellerProfile(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.orders.listForSellerProfile(user.id, storeId, pagination);
  }

  @Get('prescription-settings')
  @ApiOperation({ summary: 'Get the store prescription warning period' })
  getPrescriptionWarningSettings(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
  ) {
    return this.orders.getPrescriptionWarningSettings(user.id, storeId);
  }

  @Patch('prescription-settings')
  @ApiOperation({ summary: 'Update the store prescription warning period' })
  updatePrescriptionWarningSettings(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() input: UpdatePrescriptionWarningSettingsDto,
  ) {
    return this.orders.updatePrescriptionWarningSettings(
      user.id,
      storeId,
      input,
    );
  }

  @Get(':orderId')
  @ApiOperation({ summary: 'Get an order and status history in this store' })
  get(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.orders.get(user.id, storeId, orderId);
  }

  @Post(':orderId/accept')
  @ApiOperation({ summary: 'Accept a paid order (requires orders.accept)' })
  accept(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() input: AcceptOrderDto,
  ) {
    return this.orders.accept(user.id, storeId, orderId, input.note);
  }

  @Patch(':orderId/status')
  @ApiOperation({ summary: 'Advance an order through an allowed status transition' })
  updateStatus(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() input: UpdateStoreOrderStatusDto,
  ) {
    return this.orders.updateStatus(user.id, storeId, orderId, input);
  }

  @Post(':orderId/payments')
  @ApiOperation({ summary: 'Record a partial or full counter payment' })
  recordCounterPayment(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() input: RecordCounterPaymentDto,
  ) {
    return this.orders.recordCounterPayment(user.id, storeId, orderId, input);
  }

  @Post(':orderId/refunds')
  @ApiOperation({ summary: 'Record a counter refund and optional physical returns' })
  createCounterRefund(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() input: CreateCounterRefundDto,
  ) {
    return this.orders.createCounterRefund(user.id, storeId, orderId, input);
  }
}
