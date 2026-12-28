import { IsBoolean, IsString, Matches } from 'class-validator';

export class ConfirmInvoiceIssueDto {
  @IsBoolean()
  confirmation!: boolean;

  @IsString()
  @Matches(/^[a-f0-9]{64}$/i)
  preview_hash!: string;
}
