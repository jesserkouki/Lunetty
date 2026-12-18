import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

class CounterOrderItemDto {
  @IsUUID()
  stock_id!: string;

  @IsInt()
  @Min(1)
  quantite!: number;
}

export class CreateCounterOrderDto {
  @IsUUID()
  client_magasin_id!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CounterOrderItemDto)
  articles!: CounterOrderItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  note_client?: string;
}
