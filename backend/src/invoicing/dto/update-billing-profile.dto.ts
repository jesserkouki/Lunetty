import { TypeArticleStock } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MinLength,
  MaxLength,
  ValidateNested,
  ValidateIf,
  IsDateString,
} from 'class-validator';

export class StoreVatRateDto {
  @IsEnum(TypeArticleStock)
  categorie!: TypeArticleStock;

  @IsString()
  @Matches(/^(0|[1-9]\d{0,2})(\.\d{1,3})?$/)
  taux!: string;

  @IsDateString()
  effectif_le!: string;
}

export class UpdateBillingProfileDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  raison_sociale!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(500)
  adresse_fiscale!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  identifiant_fiscal!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  registre_commerce?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  telephone?: string;

  @IsOptional()
  @ValidateIf((_object, value) => value !== '')
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  format_numero_facture!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  format_numero_avoir!: string;

  @IsString()
  @Matches(/^(0|[1-9]\d{0,8})(\.\d{1,3})?$/)
  montant_timbre!: string;

  @IsBoolean()
  timbre_a_rendre_avoir!: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => StoreVatRateDto)
  taux_tva!: StoreVatRateDto[];
}
