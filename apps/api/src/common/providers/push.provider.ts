import { Injectable } from '@nestjs/common';

export interface PushMessageInput {
  to: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface PushSendResult {
  token: string;
  ok: boolean;
  error_code?: string;
}

export abstract class PushProvider {
  abstract send_batch(messages: PushMessageInput[]): Promise<PushSendResult[]>;
}

@Injectable()
export class FakePushProvider extends PushProvider {
  readonly sent_messages: PushMessageInput[] = [];
  private readonly unregistered_tokens = new Set<string>();

  mark_unregistered(token: string): void {
    this.unregistered_tokens.add(token);
  }

  async send_batch(messages: PushMessageInput[]): Promise<PushSendResult[]> {
    return messages.map((msg) => {
      if (this.unregistered_tokens.has(msg.to)) {
        return { token: msg.to, ok: false, error_code: 'DeviceNotRegistered' };
      }
      this.sent_messages.push(msg);
      return { token: msg.to, ok: true };
    });
  }
}

@Injectable()
export class ExpoPushProvider extends PushProvider {
  async send_batch(messages: PushMessageInput[]): Promise<PushSendResult[]> {
    if (messages.length === 0) {
      return [];
    }
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(messages),
    });

    if (!response.ok) {
      throw new Error(`Expo push HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      data?: Array<{ status: string; details?: { error?: string } }>;
    };
    const tickets = payload.data ?? [];
    return messages.map((msg, idx) => {
      const ticket = tickets[idx];
      if (!ticket || ticket.status === 'ok') {
        return { token: msg.to, ok: true };
      }
      return {
        token: msg.to,
        ok: false,
        error_code: ticket.details?.error ?? 'PushError',
      };
    });
  }
}

export function create_push_provider(
  provider_name: string = process.env.PUSH_PROVIDER ?? 'fake',
  node_env: string = process.env.NODE_ENV ?? 'development',
): PushProvider {
  if (node_env === 'production' && provider_name === 'fake') {
    throw new Error('PUSH_PROVIDER cannot be "fake" in production.');
  }
  return provider_name === 'expo' ? new ExpoPushProvider() : new FakePushProvider();
}
