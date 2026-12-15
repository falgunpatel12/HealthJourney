
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TimeOfDay } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  Max,
} from 'class-validator';

export class CreateRoutineDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  carePlanId: string;

  @ApiProperty({ example: 'Morning Hydration & Supplement', maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @ApiPropertyOptional({
    example: 'Drink 500ml water with morning dose.',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 365 })
  @IsInt()
  @Min(1)
  @Max(365)
  dayNumber: number;

  @ApiPropertyOptional({
    enum: TimeOfDay,
    default: TimeOfDay.MORNING,
  })
  @IsOptional()
  @IsEnum(TimeOfDay)
  timeOfDay?: TimeOfDay;
}
