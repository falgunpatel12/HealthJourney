
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Request,
} from '@nestjs/common';

import { AssessmentsService } from './assessments.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('assessments')
@UseGuards(JwtAuthGuard)
export class AssessmentsController {
  constructor(private readonly assessmentsService: AssessmentsService) {}

  @Post()
  create(
    @Request() req: { user: { userId: string } },
    @Body()
    body: {
      brandId: string;
      answers: Record<string, any>;
    },
  ) {
    return this.assessmentsService.create(req.user.userId, body);
  }

  @Get()
  findAll(@Request() req: { user: { userId: string } }) {
    return this.assessmentsService.findAll(req.user.userId);
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.assessmentsService.findOne(id, req.user.userId);
  }
}
