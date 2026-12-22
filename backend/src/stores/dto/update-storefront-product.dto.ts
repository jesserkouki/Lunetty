import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { STOREFRONT_PRODUCT_CONDITIONS } from './create-storefront-product.dto';

export class UpdateStorefrontProductDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean({ message: 'Indiquez si le produit comprend des verres.' })
  includesLenses?: boolean;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString({ message: 'Le nom du produit doit être du texte.' })
  @MinLength(2, {
    message: 'Le nom du produit doit contenir au moins 2 caractères.',
  })
  @MaxLength(200, {
    message: 'Le nom du produit ne peut pas dépasser 200 caractères.',
  })
  title?: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString({ message: 'La description doit être du texte.' })
  @MinLength(2, {
    message: 'La description doit contenir au moins 2 caractères.',
  })
  @MaxLength(5000, {
    message: 'La description ne peut pas dépasser 5 000 caractères.',
  })
  description?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString({ message: 'La catégorie doit être du texte.' })
  @MinLength(2, {
    message: 'La catégorie doit contenir au moins 2 caractères.',
  })
  @MaxLength(100, {
    message: 'La catégorie ne peut pas dépasser 100 caractères.',
  })
  category?: string;

  @ApiPropertyOptional({ maxLength: 80, nullable: true })
  @IsOptional()
  @IsString({ message: 'La couleur doit être du texte.' })
  @MaxLength(80, { message: 'La couleur ne peut pas dépasser 80 caractères.' })
  color?: string | null;

  @ApiPropertyOptional({ enum: STOREFRONT_PRODUCT_CONDITIONS })
  @IsOptional()
  @IsIn(STOREFRONT_PRODUCT_CONDITIONS, {
    message: 'Sélectionnez un état valide pour le produit.',
  })
  condition?: (typeof STOREFRONT_PRODUCT_CONDITIONS)[number];

  @ApiPropertyOptional({ minimum: 0.001, maximum: 999999999.999 })
  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 3 },
    { message: 'Le prix doit comporter au maximum 3 décimales.' },
  )
  @Min(0.001, { message: 'Le prix doit être supérieur à zéro.' })
  @Max(999999999.999, { message: 'Le prix indiqué est trop élevé.' })
  price?: number;

  @ApiPropertyOptional({
    minimum: 0.001,
    maximum: 999999999.999,
    nullable: true,
  })
  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 3 },
    { message: 'Le prix d’origine doit comporter au maximum 3 décimales.' },
  )
  @Min(0.001, { message: 'Le prix d’origine doit être supérieur à zéro.' })
  @Max(999999999.999, {
    message: 'Le prix d’origine indiqué est trop élevé.',
  })
  originalPrice?: number | null;
}
