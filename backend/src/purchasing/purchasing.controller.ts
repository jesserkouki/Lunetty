import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { UpdatePurchaseOrderDto } from './dto/update-purchase-order.dto';
import { PurchaseOrdersQueryDto } from './dto/purchase-orders-query.dto';
import { ReceivePurchaseOrderDto } from './dto/receive-purchase-order.dto';
import { PurchasingService } from './purchasing.service';

@Controller('stores/:storeId/suppliers')
@UseGuards(JwtAuthGuard)
@ApiTags('Purchasing')
@ApiBearerAuth()
@ApiParam({ name: 'storeId', format: 'uuid' })
export class SuppliersController {
  constructor(private readonly purchasing: PurchasingService) {}

  @Get()
  @ApiOperation({ summary: 'List suppliers for the active store' })
  list(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
  ) {
    return this.purchasing.listSuppliers(user.id, storeId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a supplier for the active store' })
  create(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() input: CreateSupplierDto,
  ) {
    return this.purchasing.createSupplier(user.id, storeId, input);
  }

  @Patch(':supplierId')
  @ApiOperation({ summary: 'Update a supplier in the active store' })
  update(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('supplierId', ParseUUIDPipe) supplierId: string,
    @Body() input: UpdateSupplierDto,
  ) {
    return this.purchasing.updateSupplier(user.id, storeId, supplierId, input);
  }
}

@Controller('stores/:storeId/purchase-orders')
@UseGuards(JwtAuthGuard)
@ApiTags('Purchasing')
@ApiBearerAuth()
@ApiParam({ name: 'storeId', format: 'uuid' })
export class PurchaseOrdersController {
  constructor(private readonly purchasing: PurchasingService) {}

  @Get('stock-options')
  @ApiOperation({ summary: 'List stock items that can be ordered from suppliers' })
  stockOptions(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
  ) {
    return this.purchasing.listStockOptions(user.id, storeId);
  }

  @Get('customer-order-lines')
  @ApiOperation({ summary: 'List customer-order lines awaiting supply' })
  customerOrderLines(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
  ) {
    return this.purchasing.listPendingCustomerOrderLines(user.id, storeId);
  }

  @Get()
  @ApiOperation({ summary: 'List purchase orders for the active store' })
  list(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() query: PurchaseOrdersQueryDto,
  ) {
    return this.purchasing.listPurchaseOrders(user.id, storeId, query);
  }

  @Get(':purchaseOrderId')
  @ApiOperation({ summary: 'Read one purchase order for the active store' })
  get(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('purchaseOrderId', ParseUUIDPipe) purchaseOrderId: string,
  ) {
    return this.purchasing.getPurchaseOrder(user.id, storeId, purchaseOrderId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a draft purchase order' })
  create(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() input: CreatePurchaseOrderDto,
  ) {
    return this.purchasing.createPurchaseOrder(user.id, storeId, input);
  }

  @Patch(':purchaseOrderId')
  @ApiOperation({ summary: 'Update a draft purchase order' })
  update(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('purchaseOrderId', ParseUUIDPipe) purchaseOrderId: string,
    @Body() input: UpdatePurchaseOrderDto,
  ) {
    return this.purchasing.updatePurchaseOrder(
      user.id,
      storeId,
      purchaseOrderId,
      input,
    );
  }

  @Post(':purchaseOrderId/send')
  @ApiOperation({ summary: 'Mark a draft purchase order as sent' })
  send(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('purchaseOrderId', ParseUUIDPipe) purchaseOrderId: string,
  ) {
    return this.purchasing.sendPurchaseOrder(
      user.id,
      storeId,
      purchaseOrderId,
    );
  }

  @Post(':purchaseOrderId/cancel')
  @ApiOperation({ summary: 'Cancel an open purchase order' })
  cancel(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('purchaseOrderId', ParseUUIDPipe) purchaseOrderId: string,
  ) {
    return this.purchasing.cancelPurchaseOrder(
      user.id,
      storeId,
      purchaseOrderId,
    );
  }

  @Post(':purchaseOrderId/receive')
  @ApiOperation({ summary: 'Record a partial or complete purchase receipt' })
  receive(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('purchaseOrderId', ParseUUIDPipe) purchaseOrderId: string,
    @Body() input: ReceivePurchaseOrderDto,
  ) {
    return this.purchasing.receivePurchaseOrder(
      user.id,
      storeId,
      purchaseOrderId,
      input,
    );
  }
}
