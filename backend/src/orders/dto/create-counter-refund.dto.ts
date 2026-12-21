import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

class PhysicalReturnLineDto {
  @IsUUID()
  article_commande_id!: string;

  @IsInt()
  @Min(1)
  quantite!: number;
}

export class CreateCounterRefundDto {
  @IsUUID()
  paiement_id!: string;

  @IsString()
  @Matches(/^(0|[1-9]\d{0,8})(\.\d{1,3})?$/)
  montant!: string;

  @IsString()
  @MaxLength(180)
  cle_idempotence!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  raison?: string;

  @IsOptional()
  @IsBoolean()
  retour_physique?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => PhysicalReturnLineDto)
  lignes_retour?: PhysicalReturnLineDto[];
}
