import { Injectable } from '@nestjs/common';

export abstract class OtpProvider {
  abstract send_otp(phone: string, code: string): Promise<void>;
}

@Injectable()
export class FakeOtpProvider extends OtpProvider {
  private readonly sent_codes = new Map<string, string>();

  async send_otp(phone: string, code: string): Promise<void> {
    this.sent_codes.set(phone, code);
    if (process.env.NODE_ENV === 'development') {
      process.stdout.write(
        `${JSON.stringify({ level: 'debug', event: 'fake_otp_sent', phone_last4: phone.slice(-4), code })}\n`,
      );
    }
  }

  get_last_code(phone: string): string | undefined {
    return this.sent_codes.get(phone);
  }
}

@Injectable()
export class Msg91OtpProvider extends OtpProvider {
  async send_otp(phone: string, code: string): Promise<void> {
    const auth_key = process.env.MSG91_AUTH_KEY;
    const template_id = process.env.MSG91_TEMPLATE_ID;
    if (!auth_key || !template_id) {
      throw new Error('MSG91_AUTH_KEY and MSG91_TEMPLATE_ID are required for Msg91OtpProvider.');
    }

    const response = await fetch('https://control.msg91.com/api/v5/otp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        authkey: auth_key,
      },
      body: JSON.stringify({
        template_id,
        mobile: phone.replace(/^\+/, ''),
        otp: code,
      }),
    });

    if (!response.ok) {
      throw new Error(`MSG91 OTP send failed with status ${response.status}.`);
    }
  }
}

export function create_otp_provider(): OtpProvider {
  const mode = process.env.OTP_PROVIDER ?? 'fake';
  if (mode === 'fake' && process.env.NODE_ENV === 'production') {
    throw new Error('OTP_PROVIDER cannot be "fake" in production.');
  }
  if (mode === 'msg91') {
    return new Msg91OtpProvider();
  }
  return new FakeOtpProvider();
}
