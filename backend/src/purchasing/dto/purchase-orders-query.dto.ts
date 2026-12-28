import { StatutCommandeAchat } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class PurchaseOrdersQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(StatutCommandeAchat)
  status?: StatutCommandeAchat;
}
