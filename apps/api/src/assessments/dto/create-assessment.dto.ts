import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNotEmptyObject,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class AssessmentAnswersDto {
  @ApiProperty({ example: 6, minimum: 0, maximum: 24 })
  @IsNumber()
  @Min(0)
  @Max(24)
  sleepHours: number;

  @ApiProperty({ enum: ['low', 'moderate', 'high'], example: 'high' })
  @IsIn(['low', 'moderate', 'high'])
  stressLevel: 'low' | 'moderate' | 'high';

  @ApiProperty({ enum: ['mild', 'moderate', 'severe'], example: 'moderate' })
  @IsIn(['mild', 'moderate', 'severe'])
  hairFallStage: 'mild' | 'moderate' | 'severe';

  @ApiProperty({ enum: ['balanced', 'irregular', 'poor'], example: 'irregular' })
  @IsIn(['balanced', 'irregular', 'poor'])
  dietQuality: 'balanced' | 'irregular' | 'poor';

  @ApiPropertyOptional({
    enum: ['normal', 'dry', 'oily', 'dandruff'],
    example: 'dandruff',
  })
  @IsOptional()
  @IsIn(['normal', 'dry', 'oily', 'dandruff'])
  scalpCondition?: 'normal' | 'dry' | 'oily' | 'dandruff';

  @ApiPropertyOptional({
    example: 'Increased shedding over the last 3 months.',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CreateAssessmentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  @IsNotEmpty()
  brandId: string;

  @ApiProperty({ type: AssessmentAnswersDto })
  @ValidateNested()
  @Type(() => AssessmentAnswersDto)
  @IsNotEmptyObject()
  answers: AssessmentAnswersDto;
}
