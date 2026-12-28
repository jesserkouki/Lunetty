import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateClientMagasinDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  prenom!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  nom!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  telephone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @IsOptional()
  @IsDateString()
  date_naissance?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  adresse_ligne?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  adresse_ville?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  identifiant_fiscal?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  numero_cnam?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  mutuelle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  consentement_donnees?: boolean;

  @IsOptional()
  @IsBoolean()
  consentement_communications?: boolean;

  @IsOptional()
  @IsBoolean()
  lier_compte_avec_consentement?: boolean;
}
