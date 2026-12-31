import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class GenerateCarePlanDto {
  @ApiProperty({
    example: 'Improve sleep consistency and manage daily stress',
    maxLength: 300,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  goal: string;

  @ApiPropertyOptional({ example: 14, minimum: 3, maximum: 90, default: 14 })
  @IsOptional()
  @IsInt()
  @Min(3)
  @Max(90)
  durationDays?: number;

  @ApiPropertyOptional({
    example: 'Prefer 15-minute morning and evening habits without equipment',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  preferences?: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'Must be true to confirm replacing an existing ACTIVE care plan.',
  })
  @IsOptional()
  @IsBoolean()
  replaceExisting?: boolean;

  @ApiPropertyOptional({
    example: 'gen-plan-req-123',
    maxLength: 100,
    description: 'Optional idempotency key to prevent duplicate plan generation.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  clientRequestId?: string;
}
