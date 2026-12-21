import { StatutCommande } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class StoreOrdersQueryDto extends PaginationDto {
  @IsOptional()
  @IsDate()
  @Type(() => Date)
  du?: Date;

  @IsOptional()
  @IsDate()
  @Type(() => Date)
  au?: Date;

  @IsOptional()
  @IsDate()
  @Type(() => Date)
  from?: Date;

  @IsOptional()
  @IsDate()
  @Type(() => Date)
  to?: Date;

  @IsOptional()
  @IsEnum(StatutCommande)
  status?: StatutCommande;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsIn(['payees', 'a_preparer'])
  type?: 'payees' | 'a_preparer';

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Type(() => Number)
  taille?: number;

  @IsOptional()
  @IsIn(['pertinence', 'date'])
  tri?: 'pertinence' | 'date';

  @IsOptional()
  @IsIn(['1'])
  payees?: string;

  @IsOptional()
  @IsIn(['1'])
  a_preparer?: string;
}
