import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeviceTokenService } from './device-token.service';
import { ExpoPushTransport } from './expo-push.transport';
import { FakePushTransport } from './fake-push.transport';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationSchedulerService } from './notification-scheduler.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { PushNotificationService } from './push-notification.service';
import { PUSH_TRANSPORT } from './push-transport.interface';

@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    NotificationPreferencesService,
    DeviceTokenService,
    ExpoPushTransport,
    FakePushTransport,
    {
      provide: PUSH_TRANSPORT,
      inject: [ConfigService, ExpoPushTransport, FakePushTransport],
      useFactory: (
        configService: ConfigService,
        expoTransport: ExpoPushTransport,
        fakeTransport: FakePushTransport,
      ) =>
        configService.get<string>('NOTIFICATIONS_ENABLED', 'false') === 'true'
          ? expoTransport
          : fakeTransport,
    },
    PushNotificationService,
    NotificationDispatcherService,
    NotificationSchedulerService,
  ],
  exports: [
    NotificationsService,
    NotificationPreferencesService,
    DeviceTokenService,
    PushNotificationService,
    NotificationDispatcherService,
    PUSH_TRANSPORT,
  ],
})
export class NotificationsModule {}
