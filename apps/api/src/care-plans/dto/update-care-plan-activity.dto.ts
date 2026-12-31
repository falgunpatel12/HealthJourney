import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateActivityFeedbackDto {
  @ApiPropertyOptional({ example: 'Felt energized after finishing', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  feedback?: string;
}
