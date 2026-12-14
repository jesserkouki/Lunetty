import { StatutSignalementProduit, StatutUtilisateur } from '@prisma/client';
import {
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class AdminProductReportsQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(StatutSignalementProduit)
  statut?: StatutSignalementProduit;
}

export class UpdateProductReportStatusDto {
  @IsIn([
    StatutSignalementProduit.IN_REVIEW,
    StatutSignalementProduit.RESOLVED,
    StatutSignalementProduit.DISMISSED,
  ])
  status!: StatutSignalementProduit;

  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  response?: string;
}

export class AdminActionReasonDto {
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  response?: string;
}

export class UpdateProductReportResponseDto {
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  reason!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  response!: string;
}

export class ReportedUserStatusDto {
  @IsIn([StatutUtilisateur.SUSPENDU, StatutUtilisateur.DESACTIVE])
  status!: StatutUtilisateur;

  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  response?: string;
}
