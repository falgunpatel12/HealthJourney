import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export const ADMIN_FAILURE_FILTERS = [
  'ALL',
  'RETRY_ELIGIBLE',
  'RETRY_EXHAUSTED',
] as const;

export type AdminFailureFilter = (typeof ADMIN_FAILURE_FILTERS)[number];

export class ListAdminFailuresQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(ADMIN_FAILURE_FILTERS)
  filter?: AdminFailureFilter = 'ALL';
}
