import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { NotificationDispatcherService } from './notification-dispatcher.service';

@Injectable()
export class NotificationSchedulerService {
  private readonly logger = new Logger(NotificationSchedulerService.name);
  private dispatchRunning = false;
  private receiptsRunning = false;

  constructor(private readonly dispatcher: NotificationDispatcherService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handleDispatchCron(): Promise<void> {
    if (this.dispatchRunning) return;
    this.dispatchRunning = true;
    try {
      const result = await this.dispatcher.dispatchDueNotifications();
      if (!result.skipped && result.claimed > 0) {
        this.logger.log(
          JSON.stringify({
            event: 'notifications_dispatch_batch',
            claimed: result.claimed,
            sent: result.sent,
            retryScheduled: result.retryScheduled,
            failed: result.failed,
          }),
        );
      }
    } catch (error) {
      this.logger.error(
        `Notification dispatch cron error: ${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );
    } finally {
      this.dispatchRunning = false;
    }
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async handleReceiptsCron(): Promise<void> {
    if (this.receiptsRunning) return;
    this.receiptsRunning = true;
    try {
      const result = await this.dispatcher.checkPendingReceipts();
      if (!result.skipped && result.checked > 0) {
        this.logger.log(
          JSON.stringify({
            event: 'notifications_receipts_checked',
            checked: result.checked,
          }),
        );
      }
    } catch (error) {
      this.logger.error(
        `Notification receipts cron error: ${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );
    } finally {
      this.receiptsRunning = false;
    }
  }
}
