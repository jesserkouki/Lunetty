import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PurchaseOrderLineDto } from './purchase-order-line.dto';

export class CreatePurchaseOrderDto {
  @IsUUID()
  fournisseur_id!: string;

  @IsOptional()
  @IsDateString()
  date_prevue?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  note?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderLineDto)
  articles!: PurchaseOrderLineDto[];
}
