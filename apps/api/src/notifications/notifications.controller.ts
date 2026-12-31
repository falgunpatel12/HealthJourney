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
import { DeviceTokenService } from './device-token.service';
import { ListNotificationsQueryDto } from './dto/list-notifications-query.dto';
import { RegisterDeviceTokenDto } from './dto/register-device-token.dto';
import { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly preferencesService: NotificationPreferencesService,
    private readonly deviceTokenService: DeviceTokenService,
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
