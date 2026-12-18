import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { SourceClientMagasin } from '@prisma/client';

export class ClientsMagasinQueryDto extends PaginationDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsEnum(SourceClientMagasin)
  source?: SourceClientMagasin;
}
