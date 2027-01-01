import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { DeviceTokenService } from './device-token.service';
import { CreateReminderScheduleDto } from './dto/create-reminder-schedule.dto';
import { ListAdminFailuresQueryDto } from './dto/list-admin-failures-query.dto';
import { ListNotificationsQueryDto } from './dto/list-notifications-query.dto';
import { RegisterDeviceTokenDto } from './dto/register-device-token.dto';
import { RetryFailedNotificationsDto } from './dto/retry-failed-notifications.dto';
import { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto';
import { UpdateReminderScheduleDto } from './dto/update-reminder-schedule.dto';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationsAdminService } from './notifications-admin.service';
import { NotificationsService } from './notifications.service';
import { ReminderScheduleService } from './reminder-schedule.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly preferencesService: NotificationPreferencesService,
    private readonly deviceTokenService: DeviceTokenService,
    private readonly reminderScheduleService: ReminderScheduleService,
    private readonly notificationsAdminService: NotificationsAdminService,
  ) {}

  @Post('devices')
  @ApiOperation({
    summary: 'Register or refresh a push notification device token for the signed-in user',
  })
  registerDevice(
    @Request() req: { user: { userId: string } },
    @Body() body: RegisterDeviceTokenDto,
  ) {
    return this.deviceTokenService.registerDevice(req.user.userId, body);
  }

  @Delete('devices/:id')
  @ApiOperation({
    summary: 'Deactivate an owned push notification device token',
  })
  deactivateDevice(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.deviceTokenService.deactivateDevice(id, req.user.userId);
  }

  @Get('preferences')
  @ApiOperation({
    summary: 'Get (or initialize default) notification preferences for the signed-in user',
  })
  getPreferences(@Request() req: { user: { userId: string } }) {
    return this.preferencesService.getPreferences(req.user.userId);
  }

  @Patch('preferences')
  @ApiOperation({
    summary: 'Update notification channel, category, quiet-hour, and timezone preferences',
  })
  updatePreferences(
    @Request() req: { user: { userId: string } },
    @Body() body: UpdateNotificationPreferencesDto,
  ) {
    return this.preferencesService.updatePreferences(req.user.userId, body);
  }

  @Get('reminders/suggestions')
  @ApiOperation({
    summary: 'Get deterministic smart reminder time suggestions outside quiet hours and conflicts',
  })
  getSuggestedReminderTimes(@Request() req: { user: { userId: string } }) {
    return this.reminderScheduleService.getSuggestedTimes(req.user.userId);
  }

  @Post('reminders')
  @ApiOperation({ summary: 'Create a custom reminder schedule' })
  createReminderSchedule(
    @Request() req: { user: { userId: string } },
    @Body() body: CreateReminderScheduleDto,
  ) {
    return this.reminderScheduleService.createSchedule(req.user.userId, body);
  }

  @Get('reminders')
  @ApiOperation({ summary: 'List custom reminder schedules for the signed-in user' })
  listReminderSchedules(@Request() req: { user: { userId: string } }) {
    return this.reminderScheduleService.listSchedules(req.user.userId);
  }

  @Patch('reminders/:id')
  @ApiOperation({ summary: 'Update an owned custom reminder schedule' })
  updateReminderSchedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
    @Body() body: UpdateReminderScheduleDto,
  ) {
    return this.reminderScheduleService.updateSchedule(
      id,
      req.user.userId,
      body,
    );
  }

  @Patch('reminders/:id/pause')
  @ApiOperation({ summary: 'Pause an owned custom reminder schedule' })
  pauseReminderSchedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.reminderScheduleService.pauseSchedule(id, req.user.userId);
  }

  @Patch('reminders/:id/resume')
  @ApiOperation({ summary: 'Resume an owned custom reminder schedule' })
  resumeReminderSchedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.reminderScheduleService.resumeSchedule(id, req.user.userId);
  }

  @Delete('reminders/:id')
  @ApiOperation({ summary: 'Delete an owned custom reminder schedule' })
  deleteReminderSchedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.reminderScheduleService.deleteSchedule(id, req.user.userId);
  }

  @Get('admin/metrics')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @ApiOperation({
    summary:
      'Get aggregate notification delivery metrics and device counts (ADMIN only)',
  })
  getAdminMetrics() {
    return this.notificationsAdminService.getMetrics();
  }

  @Get('admin/failures')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @ApiOperation({
    summary:
      'List sanitized failed notification diagnostics without user PII or tokens (ADMIN only)',
  })
  listAdminFailures(@Query() query: ListAdminFailuresQueryDto) {
    return this.notificationsAdminService.listFailures(query);
  }

  @Post('admin/retry-failed')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @ApiOperation({
    summary:
      'Safely re-queue eligible failed notifications for asynchronous retry (ADMIN only)',
  })
  retryFailedNotifications(@Body() body: RetryFailedNotificationsDto) {
    return this.notificationsAdminService.retryFailed(body);
  }

  @Get('unread-count')
  @ApiOperation({
    summary: 'Get unread non-dismissed notification count for the signed-in user',
  })
  getUnreadCount(@Request() req: { user: { userId: string } }) {
    return this.notificationsService.getUnreadCount(req.user.userId);
  }

  @Patch('read-all')
  @ApiOperation({
    summary: 'Mark all unread non-dismissed notifications as read for the signed-in user',
  })
  markAllAsRead(@Request() req: { user: { userId: string } }) {
    return this.notificationsService.markAllAsRead(req.user.userId);
  }

  @Patch(':id/read')
  @ApiOperation({
    summary: 'Mark an owned notification as read (idempotent)',
  })
  markAsRead(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.notificationsService.markAsRead(id, req.user.userId);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Soft-dismiss an owned notification (idempotent)',
  })
  dismissNotification(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.notificationsService.dismissNotification(id, req.user.userId);
  }

  @Get()
  @ApiOperation({
    summary: 'List paginated notification history for the signed-in user',
  })
  listNotifications(
    @Request() req: { user: { userId: string } },
    @Query() query: ListNotificationsQueryDto,
  ) {
    return this.notificationsService.listNotifications(req.user.userId, query);
  }
}
