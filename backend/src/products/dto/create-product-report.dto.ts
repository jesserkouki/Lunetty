import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CibleSignalementProduit,
  TypeSignalementProduit,
} from '@prisma/client';
import {
  IsEnum,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class CreateProductReportDto {
  @ApiProperty({ enum: CibleSignalementProduit })
  @IsEnum(CibleSignalementProduit)
  target!: CibleSignalementProduit;

  @ApiProperty({ enum: TypeSignalementProduit })
  @IsEnum(TypeSignalementProduit)
  type!: TypeSignalementProduit;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Required when type is OTHER.',
  })
  @ValidateIf((input: CreateProductReportDto) => input.type === TypeSignalementProduit.OTHER)
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  details?: string;
}
