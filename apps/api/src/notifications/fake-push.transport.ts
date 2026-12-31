import { Injectable } from '@nestjs/common';
import type {
  ExpoPushMessage,
  ExpoPushReceipt,
  ExpoPushTicket,
  PushTransport,
} from './push-transport.interface';

@Injectable()
export class FakePushTransport implements PushTransport {
  public sentMessages: ExpoPushMessage[] = [];
  public nextTicketOverrides = new Map<string, ExpoPushTicket>();
  public receiptsByTicketId = new Map<string, ExpoPushReceipt>();
  public nextSendError: Error | null = null;
  public nextReceiptsError: Error | null = null;
  private counter = 0;

  reset() {
    this.sentMessages = [];
    this.nextTicketOverrides.clear();
    this.receiptsByTicketId.clear();
    this.nextSendError = null;
    this.nextReceiptsError = null;
    this.counter = 0;
  }

  async sendBatch(messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]> {
    if (this.nextSendError) {
      const err = this.nextSendError;
      this.nextSendError = null;
      throw err;
    }

    const tickets: ExpoPushTicket[] = [];
    for (const msg of messages) {
      this.sentMessages.push(msg);
      const override = this.nextTicketOverrides.get(msg.to);
      if (override) {
        this.nextTicketOverrides.delete(msg.to);
        tickets.push(override);
      } else {
        this.counter += 1;
        const ticketId = `fake-ticket-${this.counter}`;
        tickets.push({ status: 'ok', id: ticketId });
        if (!this.receiptsByTicketId.has(ticketId)) {
          this.receiptsByTicketId.set(ticketId, { status: 'ok' });
        }
      }
    }
    return tickets;
  }

  async getReceipts(
    ticketIds: string[],
  ): Promise<Record<string, ExpoPushReceipt>> {
    if (this.nextReceiptsError) {
      const err = this.nextReceiptsError;
      this.nextReceiptsError = null;
      throw err;
    }

    const result: Record<string, ExpoPushReceipt> = {};
    for (const id of ticketIds) {
      const receipt = this.receiptsByTicketId.get(id);
      if (receipt) {
        result[id] = receipt;
      }
    }
    return result;
  }
}
