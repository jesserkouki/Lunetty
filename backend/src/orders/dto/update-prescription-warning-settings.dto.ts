import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export class UpdatePrescriptionWarningSettingsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(120)
  duree_avertissement_ordonnance_mois!: number;
}
