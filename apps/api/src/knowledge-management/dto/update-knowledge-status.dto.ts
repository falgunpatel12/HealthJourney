import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { KnowledgeStatus } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';

export class UpdateKnowledgeStatusDto {
  @ApiProperty({ enum: KnowledgeStatus, example: KnowledgeStatus.ACTIVE })
  @IsEnum(KnowledgeStatus)
  status: KnowledgeStatus;

  @ApiPropertyOptional({
    description:
      'Optional explicit active flag. Defaults to true for ACTIVE and false for DRAFT/ARCHIVED.',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
