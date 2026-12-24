import { Type } from 'class-transformer';
import { IsInt, IsString, Max, Min, MaxLength } from 'class-validator';

export class CreateLoyaltyRewardDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000000)
  points!: number;

  @IsString()
  @MaxLength(240)
  description!: string;
}
