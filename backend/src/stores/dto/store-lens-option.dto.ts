import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Matches,
  Min,
  ValidateIf,
} from 'class-validator';

const LENS_OPTION_IDS = [
  'design_unifocal',
  'design_bifocal',
  'design_progressive',
  'design_reading',
  'treatment_blue_light',
  'treatment_photochromic',
  'treatment_polarized',
  'treatment_anti_reflective',
  'treatment_scratch_resistant',
  'treatment_uv_protection',
];
const LENS_OPTION_ID_PATTERN = new RegExp(
  `^(?:${LENS_OPTION_IDS.join('|')}|custom-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$`,
);

export class StoreLensOptionDto {
  @ApiProperty({ description: 'Built-in option ID or a custom UUID-based ID.' })
  @IsString()
  @Matches(LENS_OPTION_ID_PATTERN)
  @MaxLength(80)
  id!: string;

  @ApiProperty({ required: false, maxLength: 80 })
  @ValidateIf(
    (option: StoreLensOptionDto) =>
      typeof option.id === 'string' && option.id.startsWith('custom-'),
  )
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(80)
  label?: string;

  @ApiProperty({ required: false, enum: ['design', 'treatment'] })
  @ValidateIf(
    (option: StoreLensOptionDto) =>
      typeof option.id === 'string' && option.id.startsWith('custom-'),
  )
  @IsIn(['design', 'treatment'])
  category?: 'design' | 'treatment';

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
