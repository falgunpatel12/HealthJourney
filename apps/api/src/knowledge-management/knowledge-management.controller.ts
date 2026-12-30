import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserThrottlerGuard } from '../assistant/guards/user-throttler.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { CreateKnowledgeDocumentDto } from './dto/create-knowledge-document.dto';
import { IngestKnowledgeDto } from './dto/ingest-knowledge.dto';
import { ListKnowledgeQueryDto } from './dto/list-knowledge-query.dto';
import { UpdateKnowledgeDocumentDto } from './dto/update-knowledge-document.dto';
import { UpdateKnowledgeStatusDto } from './dto/update-knowledge-status.dto';
import { KnowledgeManagementService } from './knowledge-management.service';

@ApiTags('Admin Knowledge')
@ApiBearerAuth()
@Controller('admin/knowledge')
@UseGuards(JwtAuthGuard, RolesGuard, UserThrottlerGuard)
@Roles('ADMIN')
@Throttle({ default: { limit: 30, ttl: 60_000 } })
export class KnowledgeManagementController {
  constructor(
    private readonly knowledgeManagementService: KnowledgeManagementService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a knowledge document (admin only)' })
  create(
    @Request() req: { user: { userId: string } },
    @Body() dto: CreateKnowledgeDocumentDto,
  ) {
    return this.knowledgeManagementService.create(req.user.userId, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List knowledge documents with pagination and filters (admin only)',
  })
  findAll(@Query() query: ListKnowledgeQueryDto) {
    return this.knowledgeManagementService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get knowledge document details and chunk metadata (admin only)',
  })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.knowledgeManagementService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update a knowledge document and invalidate stale chunks (admin only)',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateKnowledgeDocumentDto,
  ) {
    return this.knowledgeManagementService.update(id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Update knowledge document lifecycle status (admin only)',
  })
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateKnowledgeStatusDto,
  ) {
    return this.knowledgeManagementService.updateStatus(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a knowledge document and its chunks (admin only)' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.knowledgeManagementService.remove(id);
  }

  @Post(':id/ingest')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Chunk and embed an active knowledge document into pgvector (admin only)',
  })
  ingest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: IngestKnowledgeDto = {},
  ) {
    return this.knowledgeManagementService.ingest(id, dto.forceReindex ?? false);
  }

  @Post(':id/reindex')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Force re-embedding of all chunks for an active knowledge document (admin only)',
  })
  reindex(@Param('id', ParseUUIDPipe) id: string) {
    return this.knowledgeManagementService.ingest(id, true);
  }
}
