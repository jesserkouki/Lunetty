import {
  CoteOeil,
  ConceptionVerreStock,
  ModeEncaissement,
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
  IsBoolean,
  IsString,
  IsUUID,
  Max,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

class ClientBroughtFrameDto {
  @IsString()
  @MaxLength(200)
  nom!: string;

  @IsString()
  @Matches(/^(0|[1-9]\d{0,8})(\.\d{1,3})?$/)
  prix_vente!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  marque?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  modele?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string;
}

class CounterLensTechnicalEyeDto {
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

class CounterLensTechnicalOptionsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ValidateNested({ each: true })
  @Type(() => CounterLensTechnicalEyeDto)
  yeux!: CounterLensTechnicalEyeDto[];
}

class CounterOrderItemDto {
  @IsOptional()
  @IsUUID()
  stock_id?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @IsEnum(CoteOeil, { each: true })
  cotes?: CoteOeil[];

  @IsOptional()
  @IsInt()
  @Min(1)
  quantite?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => CounterLensTechnicalOptionsDto)
  options_techniques_verre?: CounterLensTechnicalOptionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => ClientBroughtFrameDto)
  monture_apportee?: ClientBroughtFrameDto;
}

class InitialCounterPaymentDto {
  @IsString()
  @Matches(/^(0|[1-9]\d{0,8})(\.\d{1,3})?$/)
  montant!: string;

  @IsEnum(ModeEncaissement)
  mode_encaissement!: ModeEncaissement;

  @IsString()
  @MaxLength(180)
  cle_idempotence!: string;
}

export class CreateCounterOrderDto {
  @IsUUID()
  client_magasin_id!: string;

  @IsOptional()
  @IsUUID()
  ordonnance_id?: string;

  @IsOptional()
  @IsBoolean()
  confirmation_avertissement_ordonnance?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CounterOrderItemDto)
  articles!: CounterOrderItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  note_client?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => InitialCounterPaymentDto)
  paiement_initial?: InitialCounterPaymentDto;
}
