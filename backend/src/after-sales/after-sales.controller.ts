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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PaginationDto } from '../common/dto/pagination.dto';
import { AfterSalesService } from './after-sales.service';
import { CreateLoyaltyRewardDto } from './dto/create-loyalty-reward.dto';
import {
  UnsubscribeAfterSalesDto,
  UpdateCommunicationConsentsDto,
} from './dto/update-communication-consents.dto';
import { UpdateAfterSalesSettingsDto } from './dto/update-after-sales-settings.dto';

@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@ApiTags('After-sales and loyalty')
@Controller('stores/:storeId/after-sales')
export class AfterSalesController {
  constructor(private readonly afterSales: AfterSalesService) {}

  @Get('settings')
  @ApiOperation({ summary: 'Get owner-only loyalty and after-sales settings' })
  getSettings(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
  ) {
    return this.afterSales.getSettings(user.id, storeId);
  }

  @Patch('settings')
  @ApiOperation({ summary: 'Update owner-only loyalty and reminder settings' })
  updateSettings(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() input: UpdateAfterSalesSettingsDto,
  ) {
    return this.afterSales.updateSettings(user.id, storeId, input);
  }

  @Get('reminders')
  @ApiOperation({ summary: 'List reminders visible to authorized members' })
  listReminders(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.afterSales.listReminders(user.id, storeId, pagination);
  }

  @Get('clients')
  @ApiOperation({ summary: 'List customer names available to after-sales staff' })
  listClients(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query('q') search?: string,
  ) {
    return this.afterSales.listClients(user.id, storeId, search);
  }

  @Get('clients/:clientId/loyalty')
  @ApiOperation({ summary: 'Read a store customer loyalty balance and history' })
  getClientLoyalty(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('clientId', ParseUUIDPipe) clientId: string,
  ) {
    return this.afterSales.getClientLoyalty(user.id, storeId, clientId);
  }

  @Post('clients/:clientId/rewards')
  @ApiOperation({ summary: 'Record a store reward (owner only)' })
  createReward(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() input: CreateLoyaltyRewardDto,
  ) {
    return this.afterSales.createReward(user.id, storeId, clientId, input);
  }

  @Get('clients/:clientId/consents')
  @ApiOperation({ summary: 'Read explicit after-sales communication consents' })
  getClientConsents(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('clientId', ParseUUIDPipe) clientId: string,
  ) {
    return this.afterSales.getClientConsents(user.id, storeId, clientId);
  }

  @Patch('clients/:clientId/consents')
  @ApiOperation({ summary: 'Grant or revoke objective-specific consents' })
  updateClientConsents(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() input: UpdateCommunicationConsentsDto,
  ) {
    return this.afterSales.updateClientConsents(
      user.id,
      storeId,
      clientId,
      input,
    );
  }
}

@Controller('after-sales')
@ApiTags('After-sales')
export class AfterSalesPublicController {
  constructor(private readonly afterSales: AfterSalesService) {}

  @Post('unsubscribe')
  @ApiOperation({ summary: 'Unsubscribe from an after-sales email reminder' })
  unsubscribe(@Body() input: UnsubscribeAfterSalesDto) {
    return this.afterSales.unsubscribe(input.jeton);
  }
}
