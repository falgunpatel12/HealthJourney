
import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Request,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';

import { RoutinesService } from './routines.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('routines')
@UseGuards(JwtAuthGuard)
export class RoutinesController {
  constructor(
    private readonly routinesService: RoutinesService,
  ) {}

  // Admin creates a routine task
  @Post()
  create(
    @Request() req: { user: { userId: string; role: string } },
    @Body()
    body: {
      carePlanId: string;
      title: string;
      description?: string;
      dayNumber: number;
      timeOfDay?: string;
    },
  ) {
    if (req.user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'Only administrators can create routine tasks',
      );
    }

    return this.routinesService.create(body);
  }

  // Customer gets their own routine tasks
  @Get()
  findAll(
    @Request() req: { user: { userId: string } },
  ) {
    return this.routinesService.findAll(req.user.userId);
  }

  // Customer marks a task as completed
  @Patch(':id/complete')
  complete(
    @Param('id') id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.routinesService.complete(
      id,
      req.user.userId,
    );
  }
}