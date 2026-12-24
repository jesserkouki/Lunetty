import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class ValidateBillingProfileDto {
  @IsBoolean()
  confirmation_comptable!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reference_validation?: string;
}
