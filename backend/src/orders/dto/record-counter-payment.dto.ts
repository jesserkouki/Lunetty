import { ModeEncaissement } from '@prisma/client';
import { IsEnum, IsString, Matches, MaxLength } from 'class-validator';

export class RecordCounterPaymentDto {
  @IsString()
  @Matches(/^(0|[1-9]\d{0,8})(\.\d{1,3})?$/)
  montant!: string;

  @IsEnum(ModeEncaissement)
  mode_encaissement!: ModeEncaissement;

  @IsString()
  @MaxLength(180)
  cle_idempotence!: string;
}
