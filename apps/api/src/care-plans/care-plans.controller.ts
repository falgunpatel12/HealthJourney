
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Request,
  UseGuards,
} from '@nestjs/common';

import { CarePlansService } from './care-plans.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('care-plans')
@UseGuards(JwtAuthGuard)
export class CarePlansController {
  constructor(
    private readonly carePlansService: CarePlansService,
  ) {}

  // Create a care plan
  @Post()
  create(
    @Request() req: { user: { userId: string; role: string } },
    @Body()
    body: {
      userId: string;
      brandId: string;
      title: string;
      description?: string;
      durationDays?: number;
    },
  ) {
    if (req.user.role !== 'ADMIN') {
      throw new (require('@nestjs/common').ForbiddenException)(
        'Only administrators can create care plans',
      );
    }

    return this.carePlansService.create(body);
  }

  // Get all care plans for logged-in customer
  @Get()
  findAll(
    @Request() req: { user: { userId: string } },
  ) {
    return this.carePlansService.findAll(req.user.userId);
  }

  // Get one care plan
  @Get(':id')
  findOne(
    @Param('id') id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.carePlansService.findOne(
      id,
      req.user.userId,
    );
  }
}
