

import {
  Controller,
  Get,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AnalyticsService } from './analytics.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';

@ApiTags('Analytics')
@ApiBearerAuth()
@Controller('analytics')
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(
    private readonly analyticsService: AnalyticsService,
  ) {}

  @Get('adherence')
  @ApiOperation({ summary: "Get today's adherence rate for the signed-in customer" })
  getAdherence(
    @Request() req: { user: { userId: string } },
  ) {
    return this.analyticsService.getCustomerAdherence(
      req.user.userId,
    );
  }

  @Get('weekly-adherence')
  @ApiOperation({ summary: 'Get 7-day daily adherence breakdown for the customer' })
  getWeeklyAdherence(
    @Request() req: { user: { userId: string } },
  ) {
    return this.analyticsService.getWeeklyAdherence(
      req.user.userId,
    );
  }

  @Get('admin-dashboard')
  @ApiOperation({ summary: 'Get platform-wide dashboard metrics (admin only)' })
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  getAdminDashboard() {
    return this.analyticsService.getAdminDashboard();
  }
}
