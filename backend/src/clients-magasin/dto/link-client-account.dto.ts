import { IsBoolean } from 'class-validator';

export class LinkClientAccountDto {
  @IsBoolean()
  consentement_explicite!: boolean;
}
