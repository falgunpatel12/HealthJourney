
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  Max,
  IsIn,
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
    enum: ['MORNING', 'AFTERNOON', 'EVENING'],
    default: 'MORNING',
  })
  @IsOptional()
  @IsString()
  @IsIn(['MORNING', 'AFTERNOON', 'EVENING'])
  timeOfDay?: string;
}
