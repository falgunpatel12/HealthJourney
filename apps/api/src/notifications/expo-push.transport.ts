import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  ExpoPushMessage,
  ExpoPushReceipt,
  ExpoPushTicket,
  PushTransport,
} from './push-transport.interface';

const EXPO_PUSH_SEND_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_PUSH_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
const EXPO_SEND_CHUNK_SIZE = 100;
const EXPO_RECEIPTS_CHUNK_SIZE = 1000;
const EXPO_HTTP_TIMEOUT_MS = 10_000;

export class RetryablePushTransportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RetryablePushTransportError';
  }
}

export class PermanentPushTransportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentPushTransportError';
  }
}

@Injectable()
export class ExpoPushTransport implements PushTransport {
  private readonly logger = new Logger(ExpoPushTransport.name);

  constructor(private readonly configService: ConfigService) {}

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    };

    const accessToken = this.configService
      .get<string>('EXPO_PUSH_ACCESS_TOKEN', '')
      .trim();
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    return headers;
  }

  private async postJson<T>(url: string, payload: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(EXPO_HTTP_TIMEOUT_MS),
      });
    } catch (error) {
      const reason =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Expo Push request timed out'
          : 'Expo Push network request failed';
      this.logger.warn(reason);
      throw new RetryablePushTransportError(reason);
    }

    if (response.status === 429 || response.status >= 500) {
      throw new RetryablePushTransportError(
        `Expo Push HTTP ${response.status}`,
      );
    }

    if (!response.ok) {
      throw new PermanentPushTransportError(
        `Expo Push HTTP ${response.status}`,
      );
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new RetryablePushTransportError('Invalid JSON response from Expo');
    }
  }

  async sendBatch(messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]> {
    if (messages.length === 0) return [];

    const allTickets: ExpoPushTicket[] = [];
    for (let i = 0; i < messages.length; i += EXPO_SEND_CHUNK_SIZE) {
      const chunk = messages.slice(i, i + EXPO_SEND_CHUNK_SIZE);
      const body = await this.postJson<{ data?: unknown }>(
        EXPO_PUSH_SEND_URL,
        chunk,
      );

      if (!body || !Array.isArray(body.data) || body.data.length !== chunk.length) {
        throw new RetryablePushTransportError(
          'Malformed Expo Push ticket response',
        );
      }

      for (const item of body.data) {
        if (
          !item ||
          typeof item !== 'object' ||
          ((item as { status?: unknown }).status !== 'ok' &&
            (item as { status?: unknown }).status !== 'error')
        ) {
          throw new RetryablePushTransportError(
            'Invalid ticket entry in Expo Push response',
          );
        }
        allTickets.push(item as ExpoPushTicket);
      }
    }

    return allTickets;
  }

  async getReceipts(
    ticketIds: string[],
  ): Promise<Record<string, ExpoPushReceipt>> {
    if (ticketIds.length === 0) return {};

    const receipts: Record<string, ExpoPushReceipt> = {};
    for (let i = 0; i < ticketIds.length; i += EXPO_RECEIPTS_CHUNK_SIZE) {
      const chunk = ticketIds.slice(i, i + EXPO_RECEIPTS_CHUNK_SIZE);
      const body = await this.postJson<{ data?: unknown }>(
        EXPO_PUSH_RECEIPTS_URL,
        { ids: chunk },
      );

      if (!body || !body.data || typeof body.data !== 'object' || Array.isArray(body.data)) {
        throw new RetryablePushTransportError(
          'Malformed Expo Push receipts response',
        );
      }

      for (const [ticketId, receipt] of Object.entries(
        body.data as Record<string, unknown>,
      )) {
        if (
          receipt &&
          typeof receipt === 'object' &&
          ((receipt as { status?: unknown }).status === 'ok' ||
            (receipt as { status?: unknown }).status === 'error')
        ) {
          receipts[ticketId] = receipt as ExpoPushReceipt;
        }
      }
    }

    return receipts;
  }
}
