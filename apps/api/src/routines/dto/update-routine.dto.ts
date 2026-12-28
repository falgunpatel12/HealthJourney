import { ApiPropertyOptional } from '@nestjs/swagger';
import { RoutineRecurrence, TimeOfDay } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateRoutineDto {
  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 365 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  dayNumber?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 365, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  endDay?: number | null;

  @ApiPropertyOptional({ enum: RoutineRecurrence })
  @IsOptional()
  @IsEnum(RoutineRecurrence)
  recurrence?: RoutineRecurrence;

  @ApiPropertyOptional({ enum: TimeOfDay })
  @IsOptional()
  @IsEnum(TimeOfDay)
  timeOfDay?: TimeOfDay;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
