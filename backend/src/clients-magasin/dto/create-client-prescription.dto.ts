import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ClientPrescriptionEyeDto } from './client-prescription-eye.dto';

export class CreateClientPrescriptionDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  titre?: string;

  @IsOptional()
  @IsDateString()
  prescrit_le?: string;

  @IsOptional()
  @IsDateString()
  expire_le?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ValidateNested({ each: true })
  @Type(() => ClientPrescriptionEyeDto)
  yeux!: ClientPrescriptionEyeDto[];
}
