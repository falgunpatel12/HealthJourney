import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class DecideAdjustmentDto {
  @ApiPropertyOptional({
    example: 'Sounds manageable, let us try shorter morning sessions',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  decisionNote?: string;
}
