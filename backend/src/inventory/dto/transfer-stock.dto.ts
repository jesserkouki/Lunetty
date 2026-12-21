import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsUUID, Min } from 'class-validator';

export class TransferStockDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  source_stock_id!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  emplacement_dest_id!: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  quantite!: number;
}
