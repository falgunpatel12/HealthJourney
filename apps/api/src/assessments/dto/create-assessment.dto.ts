
import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsNotEmptyObject,
  IsObject,
  IsUUID,
} from 'class-validator';

export class CreateAssessmentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  @IsNotEmpty()
  brandId: string;

  @ApiProperty({
    example: { sleepHours: 7, stressLevel: 'moderate', goal: 'hair-health' },
  })
  @IsObject()
  @IsNotEmptyObject()
  answers: Record<string, any>;
}
