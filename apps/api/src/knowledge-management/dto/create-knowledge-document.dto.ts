import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { KnowledgeSourceType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export const MAX_KNOWLEDGE_CONTENT_LENGTH = 50_000;

export class CreateKnowledgeDocumentDto {
  @ApiProperty({ example: 'Hydration and Hair Follicle Wellness', maxLength: 200 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @ApiProperty({
    example: 'hydration-hair-wellness',
    description: 'Unique lowercase URL-safe slug (letters, numbers, hyphens).',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message:
      'slug must contain only lowercase letters, numbers, and single hyphens',
  })
  slug: string;

  @ApiProperty({
    example: '# Hydration Basics\nConsistent hydration supports scalp and body wellness.',
    maxLength: MAX_KNOWLEDGE_CONTENT_LENGTH,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(MAX_KNOWLEDGE_CONTENT_LENGTH)
  content: string;

  @ApiProperty({ example: 'hydration-basics.md', maxLength: 200 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(200)
  source: string;

  @ApiProperty({ example: 'nutrition', maxLength: 80 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(80)
  topic: string;

  @ApiPropertyOptional({
    enum: KnowledgeSourceType,
    default: KnowledgeSourceType.MARKDOWN,
  })
  @IsOptional()
  @IsEnum(KnowledgeSourceType)
  sourceType?: KnowledgeSourceType;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    example: { audience: 'general', reviewedBy: 'editorial' },
  })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}
