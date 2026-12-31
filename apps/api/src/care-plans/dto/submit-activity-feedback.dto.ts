import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CarePlanFeedbackType } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export class SubmitActivityFeedbackDto {
  @ApiProperty({ enum: CarePlanFeedbackType, example: 'TOO_DIFFICULT' })
  @IsEnum(CarePlanFeedbackType)
  feedbackType: CarePlanFeedbackType;

  @ApiPropertyOptional({
    example: '25 minutes felt too long on a workday morning',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  feedback?: string;
}
