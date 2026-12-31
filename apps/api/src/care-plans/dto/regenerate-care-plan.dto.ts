import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class RegenerateCarePlanDto {
  @ApiProperty({
    example: true,
    description: 'Explicit user consent required before replacing the care plan.',
  })
  @IsBoolean()
  confirmReplace: boolean;

  @ApiPropertyOptional({
    example: 'Focus on evening recovery and hydration consistency',
    maxLength: 300,
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  goal?: string;

  @ApiPropertyOptional({ example: 14, minimum: 3, maximum: 90 })
  @IsOptional()
  @IsInt()
  @Min(3)
  @Max(90)
  durationDays?: number;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  preferences?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  clientRequestId?: string;
}
