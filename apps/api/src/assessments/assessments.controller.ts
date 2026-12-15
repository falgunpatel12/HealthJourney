
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  ParseUUIDPipe,
  UseGuards,
  Request,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AssessmentsService } from './assessments.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateAssessmentDto } from './dto/create-assessment.dto';

@ApiTags('Assessments')
@ApiBearerAuth()
@Controller('assessments')
@UseGuards(JwtAuthGuard)
export class AssessmentsController {
  constructor(
    private readonly assessmentsService: AssessmentsService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Submit a new assessment for the signed-in customer' })
  create(
    @Request() req: { user: { userId: string } },
    @Body() body: CreateAssessmentDto,
  ) {
    return this.assessmentsService.create(
      req.user.userId,
      body,
    );
  }

  @Get()
  @ApiOperation({ summary: 'List assessments for the signed-in customer' })
  findAll(@Request() req: { user: { userId: string } }) {
    return this.assessmentsService.findAll(req.user.userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a specific assessment owned by the customer' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.assessmentsService.findOne(
      id,
      req.user.userId,
    );
  }
}
