import { CoteOeil } from '@prisma/client';
import { IsEnum, IsInt, IsNumberString, IsOptional, Max, Min } from 'class-validator';

export class ClientPrescriptionEyeDto {
  @IsEnum(CoteOeil)
  cote!: CoteOeil;

  @IsOptional()
  @IsNumberString()
  sphere?: string;

  @IsOptional()
  @IsNumberString()
  cylindre?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(180)
  axe?: number;

  @IsOptional()
  @IsNumberString()
  addition?: string;

  @IsOptional()
  @IsNumberString()
  ecart_pupillaire?: string;
}
