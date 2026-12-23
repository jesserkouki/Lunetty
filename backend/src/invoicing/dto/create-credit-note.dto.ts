import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

class CreditNoteLineDto {
  @IsUUID()
  facture_ligne_id!: string;

  @IsInt()
  @Min(1)
  quantite!: number;
}

export class CreateCreditNoteDto {
  @IsIn(['TOTAL', 'PARTIEL'])
  type!: 'TOTAL' | 'PARTIEL';

  @IsString()
  @MaxLength(500)
  motif!: string;

  @IsOptional()
  @IsUUID()
  remboursement_id?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CreditNoteLineDto)
  lignes?: CreditNoteLineDto[];
}
