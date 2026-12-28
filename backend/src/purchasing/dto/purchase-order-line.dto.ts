import {
  CoteOeil,
  ConceptionVerreStock,
  TraitementVerreStock,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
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
  ValidateNested,
} from 'class-validator';

export class PurchaseLensEyeSnapshotDto {
  @IsEnum(CoteOeil)
  cote!: CoteOeil;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  sphere?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  cylindre?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(180)
  axe?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  addition?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  prisme?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  base?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  ecart_pupillaire?: number;
}

export class PurchaseLensSnapshotDto {
  @IsOptional()
  @IsEnum(ConceptionVerreStock)
  conception_verre?: ConceptionVerreStock;

  @IsOptional()
  @IsEnum(TraitementVerreStock)
  traitement_verre?: TraitementVerreStock;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ValidateNested({ each: true })
  @Type(() => PurchaseLensEyeSnapshotDto)
  yeux!: PurchaseLensEyeSnapshotDto[];
}

export class PurchaseLensTechnicalEyeDto {
  @IsEnum(CoteOeil)
  cote!: CoteOeil;

  @IsOptional()
  @IsEnum(ConceptionVerreStock)
  conception_verre?: ConceptionVerreStock;

  @IsOptional()
  @IsEnum(TraitementVerreStock)
  traitement_verre?: TraitementVerreStock;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  materiau?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(3)
  indice_refraction?: number;
}

export class PurchaseLensTechnicalOptionsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ValidateNested({ each: true })
  @Type(() => PurchaseLensTechnicalEyeDto)
  yeux!: PurchaseLensTechnicalEyeDto[];
}

export class PurchaseOrderLineDto {
  @IsUUID()
  stock_id!: string;

  @IsInt()
  @Min(1)
  quantite_commandee!: number;

  @IsString()
  @Matches(/^(0|[1-9]\d{0,8})(\.\d{1,3})?$/)
  prix_achat_unitaire!: string;

  @IsOptional()
  @IsUUID()
  article_commande_id?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => PurchaseLensSnapshotDto)
  caracteristiques_verre?: PurchaseLensSnapshotDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => PurchaseLensTechnicalOptionsDto)
  options_techniques_verre?: PurchaseLensTechnicalOptionsDto;
}
