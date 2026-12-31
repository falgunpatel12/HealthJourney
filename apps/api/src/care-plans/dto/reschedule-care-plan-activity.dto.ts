import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class RescheduleCarePlanActivityDto {
  @ApiProperty({ example: '2027-01-02T00:00:00.000Z' })
  @IsDateString()
  scheduledDate: string;

  @ApiPropertyOptional({
    example: '08:30',
    description: 'Optional HH:MM (24-hour) or time-of-day label',
    maxLength: 20,
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$|^(MORNING|AFTERNOON|EVENING)$/, {
    message:
      'scheduledTime must be HH:MM (24-hour) or MORNING/AFTERNOON/EVENING',
  })
  scheduledTime?: string;

  @ApiPropertyOptional({
    example: 'Shifted to tomorrow morning due to travel',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  feedback?: string;
}
