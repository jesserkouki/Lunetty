import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Matches,
  Min,
} from 'class-validator';

export class UpdateStockDto {
  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  seuil_reapprovisionnement?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 730, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(730)
  duree_approvisionnement_lentilles_jours?: number | null;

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

  @ApiPropertyOptional({ maxLength: 120, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  marque?: string | null;

  @ApiPropertyOptional({ maxLength: 160, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  modele?: string | null;

  @ApiPropertyOptional({ maxLength: 160, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  reference?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  couleur?: string | null;

  @ApiPropertyOptional({ maxLength: 60, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  code_couleur?: string | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 200, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  calibre_mm?: number | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  pont_mm?: number | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 250, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(250)
  branche_mm?: number | null;

  @ApiPropertyOptional({ maxLength: 14, nullable: true, pattern: '^\\d{8,14}$' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{8,14}$/)
  code_barres?: string | null;
}
