import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class ReceivePurchaseOrderLineDto {
  @IsUUID()
  ligne_id!: string;

  @IsInt()
  @Min(1)
  quantite!: number;
}

export class ReceivePurchaseOrderDto {
  @IsString()
  @MaxLength(180)
  cle_idempotence!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ReceivePurchaseOrderLineDto)
  articles!: ReceivePurchaseOrderLineDto[];
}
