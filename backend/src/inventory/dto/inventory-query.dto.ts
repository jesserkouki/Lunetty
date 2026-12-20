import { ApiPropertyOptional } from '@nestjs/swagger';
import { PublicCible, TypeArticleStock } from '@prisma/client';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class InventoryQueryDto extends PaginationDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  emplacementId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  locationId?: string;

  @ApiPropertyOptional({ enum: TypeArticleStock })
  @IsOptional()
  @IsEnum(TypeArticleStock)
  type?: TypeArticleStock;

  @ApiPropertyOptional({ enum: TypeArticleStock })
  @IsOptional()
  @IsEnum(TypeArticleStock)
  type_article?: TypeArticleStock;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  marque?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  couleur?: string;

  @ApiPropertyOptional({ enum: PublicCible })
  @IsOptional()
  @IsEnum(PublicCible)
  publicCible?: PublicCible;

  @ApiPropertyOptional({ maxLength: 160, description: 'Recherche tolérante dans l’identité du stock' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  @Transform(({ value, obj }) => value ?? obj.recherche)
  q?: string;

  @ApiPropertyOptional({ enum: ['OK', 'STOCK_BAS', 'RUPTURE'] })
  @IsOptional()
  @IsIn(['OK', 'STOCK_BAS', 'RUPTURE'])
  etat?: 'OK' | 'STOCK_BAS' | 'RUPTURE';

  @ApiPropertyOptional({ maxLength: 160, description: 'Marque, référence ou EAN' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  recherche?: string;

  @ApiPropertyOptional({ enum: ['pertinence', 'marque', 'modele', 'stock', 'prix', 'date'] })
  @IsOptional()
  @IsIn(['pertinence', 'marque', 'modele', 'stock', 'prix', 'date'])
  tri?: 'pertinence' | 'marque' | 'modele' | 'stock' | 'prix' | 'date';

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  ordre?: 'asc' | 'desc';

  @ApiPropertyOptional({ minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  taille?: number;
}
