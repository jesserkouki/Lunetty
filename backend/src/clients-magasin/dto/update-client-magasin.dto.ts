import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateClientMagasinDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  prenom?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  nom?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  telephone?: string | null;

  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string | null;

  @IsOptional()
  @IsDateString()
  date_naissance?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  adresse_ligne?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  adresse_ville?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  identifiant_fiscal?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  numero_cnam?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  mutuelle?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  notes?: string | null;

  @IsOptional()
  @IsBoolean()
  consentement_donnees?: boolean;

  @IsOptional()
  @IsBoolean()
  consentement_communications?: boolean;
}
