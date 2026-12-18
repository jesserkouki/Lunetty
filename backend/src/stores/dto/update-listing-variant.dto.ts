import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

export class UpdateListingVariantDto {
  @ApiPropertyOptional({ type: String, example: '120.000' })
  @IsOptional()
  @IsString()
  @Matches(/^(?=.*[1-9])\d{1,9}(?:\.\d{1,3})?$/)
  prix?: string;

  @ApiPropertyOptional({ type: String, example: '150.000' })
  @IsOptional()
  @IsString()
  @Matches(/^(?=.*[1-9])\d{1,9}(?:\.\d{1,3})?$/)
  prix_compare?: string;

  @ApiPropertyOptional({ minLength: 3, maxLength: 3 })
  @IsOptional()
  @IsString()
  @Length(3, 3)
  devise?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference_magasin?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  code_barres_magasin?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  est_disponible?: boolean;
}
