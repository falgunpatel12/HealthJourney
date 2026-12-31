import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CarePlansModule } from '../care-plans/care-plans.module';
import { CarePlanReminderService } from './care-plan-reminder.service';
import { DeviceTokenService } from './device-token.service';
import { ExpoPushTransport } from './expo-push.transport';
import { FakePushTransport } from './fake-push.transport';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationSchedulerService } from './notification-scheduler.service';
import { NotificationsAdminService } from './notifications-admin.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { PushNotificationService } from './push-notification.service';
import { PUSH_TRANSPORT } from './push-transport.interface';
import { ReminderScheduleService } from './reminder-schedule.service';

@Module({
  imports: [CarePlansModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    NotificationsAdminService,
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
    CarePlanReminderService,
    ReminderScheduleService,
    NotificationSchedulerService,
  ],
  exports: [
    NotificationsService,
    NotificationsAdminService,
    NotificationPreferencesService,
    DeviceTokenService,
    PushNotificationService,
    NotificationDispatcherService,
    CarePlanReminderService,
    ReminderScheduleService,
    PUSH_TRANSPORT,
  ],
})
export class NotificationsModule {}
