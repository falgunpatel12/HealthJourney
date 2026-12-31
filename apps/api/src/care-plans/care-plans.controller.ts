import {
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Body,
  Param,
  ParseUUIDPipe,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CarePlanActivityStatus } from '@prisma/client';

import { AiCarePlanGeneratorService } from './ai-care-plan-generator.service';
import { CarePlanAdaptiveService } from './care-plan-adaptive.service';
import { CarePlanProgressService } from './care-plan-progress.service';
import { CarePlanRecommendationsService } from './care-plan-recommendations.service';
import { CarePlanScheduleService } from './care-plan-schedule.service';
import { CarePlansService } from './care-plans.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { CreateCarePlanActivityDto } from './dto/create-care-plan-activity.dto';
import { CreateCarePlanDto } from './dto/create-care-plan.dto';
import { CreateRecommendationsDto } from './dto/create-recommendations.dto';
import { DecideAdjustmentDto } from './dto/decide-adjustment.dto';
import { GenerateCarePlanDto } from './dto/generate-care-plan.dto';
import { RegenerateCarePlanDto } from './dto/regenerate-care-plan.dto';
import { RescheduleCarePlanActivityDto } from './dto/reschedule-care-plan-activity.dto';
import { SubmitActivityFeedbackDto } from './dto/submit-activity-feedback.dto';
import { UpdateActivityFeedbackDto } from './dto/update-care-plan-activity.dto';
import { UpdateCarePlanDto } from './dto/update-care-plan.dto';

@ApiTags('Care Plans')
@ApiBearerAuth()
@Controller('care-plans')
@UseGuards(JwtAuthGuard)
export class CarePlansController {
  constructor(
    private readonly carePlansService: CarePlansService,
    private readonly aiCarePlanGeneratorService: AiCarePlanGeneratorService,
    private readonly recommendationsService: CarePlanRecommendationsService,
    private readonly scheduleService: CarePlanScheduleService,
    private readonly progressService: CarePlanProgressService,
    private readonly adaptiveService: CarePlanAdaptiveService,
  ) {}

  @Post()
  @ApiOperation({
    summary:
      'Assign a personalized care plan with optional initial tasks in one transaction (admin only)',
  })
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  create(@Body() body: CreateCarePlanDto) {
    return this.carePlansService.create(body);
  }

  @Post('generate')
  @ApiOperation({
    summary: 'Generate a personalized AI wellness care plan for the signed-in user',
  })
  generate(
    @Request() req: { user: { userId: string } },
    @Body() body: GenerateCarePlanDto,
  ) {
    return this.aiCarePlanGeneratorService.generate(req.user.userId, body);
  }

  @Post('recommendations')
  @ApiOperation({
    summary:
      'Generate and save assessment- and goal-based wellness recommendations',
  })
  createRecommendations(
    @Request() req: { user: { userId: string } },
    @Body() body: CreateRecommendationsDto,
  ) {
    return this.recommendationsService.generateRecommendations(
      req.user.userId,
      body,
    );
  }

  @Get('recommendations')
  @ApiOperation({
    summary: 'List persisted wellness recommendations for the signed-in user',
  })
  listRecommendations(@Request() req: { user: { userId: string } }) {
    return this.recommendationsService.listRecommendations(req.user.userId);
  }

  @Get('progress/summary')
  @ApiOperation({
    summary: 'Get overall care plan progress, streaks, and category breakdown for the signed-in user',
  })
  getUserProgressSummary(@Request() req: { user: { userId: string } }) {
    return this.progressService.getUserProgressSummary(req.user.userId);
  }

  @Get('admin/analytics')
  @ApiOperation({
    summary: 'Get aggregate care plan and activity analytics (admin only)',
  })
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  getAdminAnalytics() {
    return this.progressService.getAdminCarePlanAnalytics();
  }

  @Get()
  @ApiOperation({ summary: 'List care plans for the signed-in customer' })
  findAll(@Request() req: { user: { userId: string } }) {
    return this.carePlansService.findAll(req.user.userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a specific care plan owned by the customer' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.carePlansService.findOne(id, req.user.userId);
  }

  @Get(':id/progress')
  @ApiOperation({
    summary: 'Get daily, weekly, monthly progress, streaks, and category breakdown for an owned care plan',
  })
  getPlanProgress(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.progressService.getPlanProgress(id, req.user.userId);
  }

  @Post(':id/regenerate')
  @ApiOperation({
    summary: 'Regenerate an owned care plan with explicit replacement consent',
  })
  regenerate(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
    @Body() body: RegenerateCarePlanDto,
  ) {
    return this.aiCarePlanGeneratorService.regenerate(
      id,
      req.user.userId,
      body,
    );
  }

  @Get(':id/activities/today')
  @ApiOperation({
    summary: "List today's scheduled activities for an owned care plan (Asia/Kolkata)",
  })
  getTodayActivities(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.scheduleService.getTodayActivities(id, req.user.userId);
  }

  @Get(':id/activities')
  @ApiOperation({
    summary: 'List chronological activities for an owned care plan',
  })
  listActivities(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
    @Query('status') status?: CarePlanActivityStatus,
    @Query('date') date?: string,
  ) {
    return this.scheduleService.listActivities(id, req.user.userId, {
      status,
      date,
    });
  }

  @Get(':id/schedule')
  @ApiOperation({
    summary: 'Get day-by-day chronological schedule and completion summary',
  })
  getSchedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.scheduleService.getSchedule(id, req.user.userId);
  }

  @Patch('activities/:activityId/complete')
  @ApiOperation({ summary: 'Idempotently mark an owned care plan activity COMPLETED' })
  completeActivity(
    @Param('activityId', ParseUUIDPipe) activityId: string,
    @Request() req: { user: { userId: string } },
    @Body() body: UpdateActivityFeedbackDto,
  ) {
    return this.scheduleService.completeActivity(
      activityId,
      req.user.userId,
      body?.feedback,
    );
  }

  @Patch('activities/:activityId/skip')
  @ApiOperation({ summary: 'Idempotently mark an owned care plan activity SKIPPED' })
  skipActivity(
    @Param('activityId', ParseUUIDPipe) activityId: string,
    @Request() req: { user: { userId: string } },
    @Body() body: UpdateActivityFeedbackDto,
  ) {
    return this.scheduleService.skipActivity(
      activityId,
      req.user.userId,
      body?.feedback,
    );
  }

  @Patch('activities/:activityId/reschedule')
  @ApiOperation({ summary: 'Reschedule a pending owned care plan activity' })
  rescheduleActivity(
    @Param('activityId', ParseUUIDPipe) activityId: string,
    @Request() req: { user: { userId: string } },
    @Body() body: RescheduleCarePlanActivityDto,
  ) {
    return this.scheduleService.rescheduleActivity(
      activityId,
      req.user.userId,
      body,
    );
  }

  @Patch('activities/:activityId/feedback')
  @ApiOperation({
    summary: 'Submit structured feedback on an owned care plan activity',
  })
  submitActivityFeedback(
    @Param('activityId', ParseUUIDPipe) activityId: string,
    @Request() req: { user: { userId: string } },
    @Body() body: SubmitActivityFeedbackDto,
  ) {
    return this.adaptiveService.submitActivityFeedback(
      activityId,
      req.user.userId,
      body,
    );
  }

  @Post(':id/adjustments/analyze')
  @ApiOperation({
    summary:
      'Analyze activity feedback/skips and generate explainable adaptive care plan adjustments',
  })
  analyzeAdjustments(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.adaptiveService.analyzeAndSuggestAdjustments(
      id,
      req.user.userId,
    );
  }

  @Get(':id/adjustments')
  @ApiOperation({
    summary: 'List adaptive adjustment suggestions and history for an owned care plan',
  })
  listAdjustments(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.adaptiveService.listAdjustments(id, req.user.userId);
  }

  @Patch('adjustments/:adjustmentId/accept')
  @ApiOperation({
    summary: 'Accept a pending adaptive adjustment and apply it to pending activities',
  })
  acceptAdjustment(
    @Param('adjustmentId', ParseUUIDPipe) adjustmentId: string,
    @Request() req: { user: { userId: string } },
    @Body() body: DecideAdjustmentDto,
  ) {
    return this.adaptiveService.acceptAdjustment(
      adjustmentId,
      req.user.userId,
      body,
    );
  }

  @Patch('adjustments/:adjustmentId/reject')
  @ApiOperation({
    summary: 'Reject a pending adaptive adjustment without modifying the care plan',
  })
  rejectAdjustment(
    @Param('adjustmentId', ParseUUIDPipe) adjustmentId: string,
    @Request() req: { user: { userId: string } },
    @Body() body: DecideAdjustmentDto,
  ) {
    return this.adaptiveService.rejectAdjustment(
      adjustmentId,
      req.user.userId,
      body,
    );
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit, pause, resume, or complete a care plan (admin only)' })
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateCarePlanDto,
  ) {
    return this.carePlansService.update(id, body);
  }

  @Post(':id/activities')
  @ApiOperation({ summary: 'Add a scheduled activity to an owned care plan' })
  createActivity(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
    @Body() body: CreateCarePlanActivityDto,
  ) {
    return this.carePlansService.createActivity(id, req.user.userId, body);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a care plan and its routine tasks (admin only)' })
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.carePlansService.remove(id);
  }
}
