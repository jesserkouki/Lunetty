import { ModeEncaissement } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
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

class InitialCounterPaymentDto {
  @IsString()
  @Matches(/^(0|[1-9]\d{0,8})(\.\d{1,3})?$/)
  montant!: string;

  @IsEnum(ModeEncaissement)
  mode_encaissement!: ModeEncaissement;

  @IsString()
  @MaxLength(180)
  cle_idempotence!: string;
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

  @IsOptional()
  @ValidateNested()
  @Type(() => InitialCounterPaymentDto)
  paiement_initial?: InitialCounterPaymentDto;
}
