import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Min,
} from 'class-validator';

export class UpdateStockDto {
  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  seuil_reapprovisionnement?: number;

  @ApiPropertyOptional({
    type: String,
    example: '120.000',
    description: 'Selling price per unit in the store currency',
  })
  @IsOptional()
  @IsString()
  @Matches(/^(?=.*[1-9])\d{1,9}(?:\.\d{1,3})?$/)
  prix_vente?: string;

  @ApiPropertyOptional({
    description: 'Whether this frame stock item is published to the public shop',
  })
  @IsOptional()
  @IsBoolean()
  est_publie?: boolean;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  catalogueProductId?: string | null;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  catalogueVariantId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  catalogueImageId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  frameImageUploadId?: string | null;
}
