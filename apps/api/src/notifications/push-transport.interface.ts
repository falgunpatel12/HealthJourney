export const PUSH_TRANSPORT = Symbol('PUSH_TRANSPORT');

export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default';
  priority?: 'default' | 'normal' | 'high';
}

export interface ExpoPushTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: {
    error?: string;
  };
}

export interface ExpoPushReceipt {
  status: 'ok' | 'error';
  message?: string;
  details?: {
    error?: string;
  };
}

export interface PushTransport {
  sendBatch(messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]>;
  getReceipts(ticketIds: string[]): Promise<Record<string, ExpoPushReceipt>>;
}
