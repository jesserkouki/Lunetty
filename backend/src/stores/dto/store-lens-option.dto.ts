import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const LENS_OPTION_IDS = [
  'design_unifocal',
  'design_bifocal',
  'design_progressive',
  'design_reading',
  'design_other',
  'treatment_blue_light',
  'treatment_photochromic',
  'treatment_polarized',
  'treatment_anti_reflective',
  'treatment_scratch_resistant',
  'treatment_uv_protection',
  'treatment_other',
];

export class StoreLensOptionDto {
  @ApiProperty({ enum: LENS_OPTION_IDS })
  @IsString()
  @IsIn(LENS_OPTION_IDS)
  @MaxLength(40)
  id!: string;

  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;

  @ApiProperty({ minimum: 0, maximum: 100000 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(100000)
  supplement!: number;
}
