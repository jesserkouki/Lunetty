import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AgeMontureStock,
  ConceptionVerreStock,
  PublicCible,
  TraitementVerreStock,
  TypeArticleStock,
  UniteStock,
  PortLentilles,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateStockDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Optional direct link to a shared catalogue product',
  })
  @IsOptional()
  @IsUUID()
  catalogueProductId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Optional direct link to a shared catalogue variant',
  })
  @IsOptional()
  @IsUUID()
  catalogueVariantId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Verified catalogue image selected for this frame',
  })
  @IsOptional()
  @IsUUID()
  catalogueImageId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Uploaded frame image owned by this store',
  })
  @IsOptional()
  @IsUUID()
  frameImageUploadId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Idempotency key reused for retries of this stock creation',
  })
  @IsOptional()
  @IsUUID()
  creationRequestId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Lien facultatif avec une variante du catalogue',
  })
  @IsOptional()
  @IsUUID()
  storeListingVariantId?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  emplacement_id!: string;

  @ApiProperty({ enum: TypeArticleStock })
  @IsEnum(TypeArticleStock)
  type_article!: TypeArticleStock;

  @ApiPropertyOptional({ enum: ConceptionVerreStock })
  @IsOptional()
  @IsEnum(ConceptionVerreStock)
  conception_verre?: ConceptionVerreStock;

  @ApiPropertyOptional({ enum: TraitementVerreStock })
  @IsOptional()
  @IsEnum(TraitementVerreStock)
  traitement_verre?: TraitementVerreStock;

  @ApiPropertyOptional({ description: 'Puissance optique de l’œil droit' })
  @Type(() => Number)
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  puissance_droite?: number;

  @ApiPropertyOptional({ description: 'Puissance optique de l’œil gauche' })
  @Type(() => Number)
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  puissance_gauche?: number;

  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  marque_reference?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  marque?: string;

  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  modele?: string;

  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  reference?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  couleur?: string;

  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  code_couleur?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 200 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  calibre_mm?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  pont_mm?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 250 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(250)
  branche_mm?: number;

  @ApiPropertyOptional({ maxLength: 14, pattern: '^\\d{8,14}$' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{8,14}$/)
  code_barres?: string;

  @ApiPropertyOptional({ enum: AgeMontureStock })
  @IsOptional()
  @IsEnum(AgeMontureStock)
  age_monture?: AgeMontureStock;

  @ApiPropertyOptional({ enum: PublicCible })
  @IsOptional()
  @IsEnum(PublicCible)
  public_cible?: PublicCible;

  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  taille_monture?: string;

  @ApiProperty({ minimum: 0, default: 0 })
  @IsInt()
  @Min(0)
  quantite_disponible = 0;

  @ApiProperty({ minimum: 0, default: 0 })
  @IsInt()
  @Min(0)
  seuil_reapprovisionnement = 0;

  @ApiPropertyOptional({ enum: UniteStock })
  @IsOptional()
  @IsEnum(UniteStock)
  unite_stock?: UniteStock;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  contenance_boite?: number;

  @ApiPropertyOptional({ enum: PortLentilles })
  @IsOptional()
  @IsEnum(PortLentilles)
  port_lentilles?: PortLentilles;

  @ApiPropertyOptional({ minimum: 1, maximum: 730 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(730)
  duree_approvisionnement_lentilles_jours?: number;

  @ApiProperty({
    type: String,
    example: '120.000',
    description: 'Selling price per unit in the store currency',
  })
  @IsString()
  @Matches(/^(?=.*[1-9])\d{1,9}(?:\.\d{1,3})?$/)
  prix_vente!: string;

  @ApiPropertyOptional({
    type: String,
    example: '70.000',
    description: 'Purchase cost per unit in TND',
  })
  @IsOptional()
  @IsString()
  @Matches(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/)
  prix_achat?: string;
}
