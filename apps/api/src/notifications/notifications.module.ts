import { Module } from '@nestjs/common';
import { DeviceTokenService } from './device-token.service';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    NotificationPreferencesService,
    DeviceTokenService,
  ],
  exports: [
    NotificationsService,
    NotificationPreferencesService,
    DeviceTokenService,
  ],
})
export class NotificationsModule {}
