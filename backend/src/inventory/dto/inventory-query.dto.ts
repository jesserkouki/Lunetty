import { ApiPropertyOptional } from '@nestjs/swagger';
import { TypeArticleStock } from '@prisma/client';
import {
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class InventoryQueryDto extends PaginationDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  locationId?: string;

  @ApiPropertyOptional({ enum: TypeArticleStock })
  @IsOptional()
  @IsEnum(TypeArticleStock)
  type_article?: TypeArticleStock;

  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  marque?: string;

  @ApiPropertyOptional({ enum: ['OK', 'STOCK_BAS', 'RUPTURE'] })
  @IsOptional()
  @IsIn(['OK', 'STOCK_BAS', 'RUPTURE'])
  etat?: 'OK' | 'STOCK_BAS' | 'RUPTURE';

  @ApiPropertyOptional({ maxLength: 160, description: 'Marque, référence ou EAN' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  recherche?: string;
}
