import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsNumber, Max, Min } from 'class-validator';

export class UpdateAfterSalesSettingsDto {
  @IsBoolean()
  fidelite_active!: boolean;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  @Max(10000)
  points_par_dinar!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  @Max(1000)
  valeur_point_tnd!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(120)
  expiration_mois!: number;

  @IsBoolean()
  controle_vue_actif!: boolean;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  controle_vue_mois!: number;

  @IsBoolean()
  lentilles_actif!: boolean;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(180)
  delai_relance_jours!: number;
}
