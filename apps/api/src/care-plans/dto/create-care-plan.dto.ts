import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RoutineRecurrence, TimeOfDay } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateCarePlanTaskDto {
  @ApiProperty({ example: 'Morning Hydration & Supplement', maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 365 })
  @IsInt()
  @Min(1)
  @Max(365)
  dayNumber: number;

  @ApiPropertyOptional({ example: 30, minimum: 1, maximum: 365 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  endDay?: number;

  @ApiPropertyOptional({
    enum: RoutineRecurrence,
    default: RoutineRecurrence.DAILY,
  })
  @IsOptional()
  @IsEnum(RoutineRecurrence)
  recurrence?: RoutineRecurrence;

  @ApiPropertyOptional({
    enum: TimeOfDay,
    default: TimeOfDay.MORNING,
  })
  @IsOptional()
  @IsEnum(TimeOfDay)
  timeOfDay?: TimeOfDay;
}

export class CreateCarePlanDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  userId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  brandId: string;

  @ApiProperty({ example: '30-Day Stress & Sleep Recovery', maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @ApiPropertyOptional({
    example: 'Daily guided breathing, hydration, and evening wind-down.',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ example: 30, minimum: 1, maximum: 365, default: 30 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  durationDays?: number;

  @ApiPropertyOptional({
    type: [CreateCarePlanTaskDto],
    description:
      'Optional initial routine tasks created atomically inside the same database transaction.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => CreateCarePlanTaskDto)
  tasks?: CreateCarePlanTaskDto[];
}
