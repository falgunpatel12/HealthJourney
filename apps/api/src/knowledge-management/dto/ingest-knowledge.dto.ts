import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

export class IngestKnowledgeDto {
  @ApiPropertyOptional({
    default: false,
    description: 'When true, re-embeds all chunks even if hashes match.',
  })
  @IsOptional()
  @IsBoolean()
  forceReindex?: boolean = false;
}
