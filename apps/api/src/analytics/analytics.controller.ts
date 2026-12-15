

import {
  Controller,
  Get,
  Request,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';

import { AnalyticsService } from './analytics.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('analytics')
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(
    private readonly analyticsService: AnalyticsService,
  ) {}

  @Get('adherence')
  getAdherence(
    @Request() req: { user: { userId: string } },
  ) {
    return this.analyticsService.getCustomerAdherence(
      req.user.userId,
    );
  }

  @Get('weekly-adherence')
  getWeeklyAdherence(
    @Request() req: { user: { userId: string } },
  ) {
    return this.analyticsService.getWeeklyAdherence(
      req.user.userId,
    );
  }

  @Get('admin-dashboard')
  getAdminDashboard(
    @Request() req: {
      user: { userId: string; role: string };
    },
  ) {
    if (req.user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'Only admins can access dashboard analytics',
      );
    }

    return this.analyticsService.getAdminDashboard();
  }
}
