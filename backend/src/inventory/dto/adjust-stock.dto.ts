import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Length, Min } from 'class-validator';

export class AdjustStockDto {
  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  nouvelle_quantite!: number;

  @ApiProperty({ minLength: 1, maxLength: 2000 })
  @IsString()
  @Length(1, 2000)
  note!: string;
}
