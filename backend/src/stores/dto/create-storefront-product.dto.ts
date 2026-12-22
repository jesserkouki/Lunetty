import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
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

export const STOREFRONT_PRODUCT_CONDITIONS = [
  'NEUF',
  'TRES_BON_ETAT',
  'BON_ETAT',
  'ETAT_CORRECT',
] as const;

export class CreateStorefrontProductDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean({ message: 'Indiquez si le produit comprend des verres.' })
  includesLenses?: boolean;

  @ApiProperty({ maxLength: 200 })
  @IsString({ message: 'Le nom du produit doit être du texte.' })
  @MinLength(2, {
    message: 'Le nom du produit doit contenir au moins 2 caractères.',
  })
  @MaxLength(200, {
    message: 'Le nom du produit ne peut pas dépasser 200 caractères.',
  })
  title!: string;

  @ApiProperty({ maxLength: 5000 })
  @IsString({ message: 'La description doit être du texte.' })
  @MinLength(2, {
    message: 'La description doit contenir au moins 2 caractères.',
  })
  @MaxLength(5000, {
    message: 'La description ne peut pas dépasser 5 000 caractères.',
  })
  description!: string;

  @ApiProperty({ maxLength: 100 })
  @IsString({ message: 'La catégorie doit être du texte.' })
  @MinLength(2, {
    message: 'La catégorie doit contenir au moins 2 caractères.',
  })
  @MaxLength(100, {
    message: 'La catégorie ne peut pas dépasser 100 caractères.',
  })
  category!: string;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString({ message: 'La couleur doit être du texte.' })
  @MaxLength(80, { message: 'La couleur ne peut pas dépasser 80 caractères.' })
  color?: string;

  @ApiProperty({ enum: STOREFRONT_PRODUCT_CONDITIONS })
  @IsIn(STOREFRONT_PRODUCT_CONDITIONS, {
    message: 'Sélectionnez un état valide pour le produit.',
  })
  condition!: (typeof STOREFRONT_PRODUCT_CONDITIONS)[number];

  @ApiProperty({ minimum: 0.001, maximum: 999999999.999 })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 3 },
    { message: 'Le prix doit comporter au maximum 3 décimales.' },
  )
  @Min(0.001, { message: 'Le prix doit être supérieur à zéro.' })
  @Max(999999999.999, { message: 'Le prix indiqué est trop élevé.' })
  price!: number;

  @ApiPropertyOptional({ minimum: 0.001, maximum: 999999999.999 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 3 },
    { message: 'Le prix d’origine doit comporter au maximum 3 décimales.' },
  )
  @Min(0.001, { message: 'Le prix d’origine doit être supérieur à zéro.' })
  @Max(999999999.999, {
    message: 'Le prix d’origine indiqué est trop élevé.',
  })
  originalPrice?: number;
}
