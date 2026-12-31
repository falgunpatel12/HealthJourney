import { ApiPropertyOptional } from '@nestjs/swagger';
import { CarePlanActivityCategory } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateRecommendationsDto {
  @ApiPropertyOptional({
    example: ['Improve sleep consistency', 'Reduce evening stress'],
    maxItems: 5,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  goals?: string[];

  @ApiPropertyOptional({
    enum: CarePlanActivityCategory,
    isArray: true,
    example: [CarePlanActivityCategory.SLEEP, CarePlanActivityCategory.STRESS],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsEnum(CarePlanActivityCategory, { each: true })
  preferredCategories?: CarePlanActivityCategory[];

  @ApiPropertyOptional({
    example: 'Evening routines are easier for me than morning ones',
    maxLength: 400,
  })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  feedback?: string;
}
