import { IsIn, IsString, Matches } from 'class-validator';

export class ConfirmCounterOrderRegularizationDto {
  @IsIn([true])
  confirmation!: true;

  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  preview_hash!: string;
}
