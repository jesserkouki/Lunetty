import {
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SellerDashboardQueryDto } from './dto/seller-dashboard-query.dto';
import { SellerDashboardService } from './seller-dashboard.service';

@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@ApiTags('Seller Dashboard')
@Controller('vendeur')
export class SellerDashboardController {
  constructor(private readonly dashboard: SellerDashboardService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Get live metrics for an active seller store' })
  getDashboard(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Query() query: SellerDashboardQueryDto,
  ) {
    return this.dashboard.getDashboard(
      user.id,
      query.magasinId,
      query.periode,
    );
  }
}
