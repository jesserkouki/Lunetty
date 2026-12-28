import { Type } from 'class-transformer';
import { CanalCommunicationMagasin, ObjectifCommunicationMagasin } from '@prisma/client';
import { IsArray, IsBoolean, IsEnum, IsString, MaxLength, ValidateNested } from 'class-validator';

export class CommunicationConsentInputDto {
  @IsEnum(ObjectifCommunicationMagasin)
  objectif!: ObjectifCommunicationMagasin;

  @IsEnum(CanalCommunicationMagasin)
  canal!: CanalCommunicationMagasin;

  @IsBoolean()
  actif!: boolean;
}

export class UpdateCommunicationConsentsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CommunicationConsentInputDto)
  consentements!: CommunicationConsentInputDto[];
}

export class UnsubscribeAfterSalesDto {
  @IsString()
  @MaxLength(200)
  jeton!: string;
}
