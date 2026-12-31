import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CarePlanActivityCategory } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateCarePlanActivityDto {
  @ApiProperty({ example: 'Morning 20-Minute Brisk Walk', maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    enum: CarePlanActivityCategory,
    default: CarePlanActivityCategory.HABITS,
  })
  @IsOptional()
  @IsEnum(CarePlanActivityCategory)
  category?: CarePlanActivityCategory;

  @ApiProperty({ example: '2026-12-31T00:00:00.000Z' })
  @IsDateString()
  scheduledDate: string;

  @ApiPropertyOptional({ example: 20, minimum: 1, maximum: 480, default: 15 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(480)
  estimatedDuration?: number;
}
