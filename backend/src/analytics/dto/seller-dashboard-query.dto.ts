import { Type } from 'class-transformer';
import { IsIn, IsUUID } from 'class-validator';

export const SELLER_DASHBOARD_PERIODS = ['7j', '30j', '90j', '12m'] as const;
export type SellerDashboardPeriod = (typeof SELLER_DASHBOARD_PERIODS)[number];

export class SellerDashboardQueryDto {
  @IsUUID()
  magasinId!: string;

  @Type(() => String)
  @IsIn(SELLER_DASHBOARD_PERIODS)
  periode!: SellerDashboardPeriod;
}
