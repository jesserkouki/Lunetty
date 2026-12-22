import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  ValidateNested,
} from 'class-validator';
import { CreateStoreDto } from './create-store.dto';
import { StoreLensOptionDto } from './store-lens-option.dto';

export class UpdateStoreDto extends PartialType(
  OmitType(CreateStoreDto, [
    'code_enregistrement',
  ] as const),
) {
  @ApiPropertyOptional({ type: [StoreLensOptionDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique((option: StoreLensOptionDto) => option.id)
  @ValidateNested({ each: true })
  @Type(() => StoreLensOptionDto)
  options_verres?: StoreLensOptionDto[];
}
