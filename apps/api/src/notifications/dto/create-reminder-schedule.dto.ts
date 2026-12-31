import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CarePlanActivityCategory, ReminderFrequency } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateReminderScheduleDto {
  @ApiProperty({ example: 'Morning Hydration Reminder', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title: string;

  @ApiPropertyOptional({
    enum: CarePlanActivityCategory,
    default: CarePlanActivityCategory.GENERAL_WELLNESS,
  })
  @IsOptional()
  @IsEnum(CarePlanActivityCategory)
  category?: CarePlanActivityCategory;

  @ApiPropertyOptional({
    enum: ReminderFrequency,
    default: ReminderFrequency.DAILY,
  })
  @IsOptional()
  @IsEnum(ReminderFrequency)
  frequency?: ReminderFrequency;

  @ApiProperty({ example: '08:30', description: 'HH:MM in 24-hour format' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'reminderTime must use HH:MM (24-hour) format',
  })
  reminderTime: string;

  @ApiPropertyOptional({
    example: [1, 3, 5],
    description: '0 (Sun) through 6 (Sat)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  daysOfWeek?: number[];

  @ApiPropertyOptional({ example: 'Asia/Kolkata', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}
