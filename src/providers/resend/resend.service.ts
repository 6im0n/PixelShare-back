import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

type SendArgs = { to: string; subject: string; html: string; from?: string };

@Injectable()
export class ResendService {
  private readonly logger = new Logger(ResendService.name);
  private readonly client: Resend | null;
  private readonly defaultFrom: string;

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('RESEND_API_KEY');
    this.defaultFrom = config.get<string>('RESEND_FROM') ?? 'PixelShare <noreply@pixelshare.local>';
    this.client = apiKey ? new Resend(apiKey) : null;
  }

  async send({ to, subject, html, from }: SendArgs): Promise<void> {
    if (!this.client) {
      this.logger.warn('RESEND_API_KEY missing — skipping outbound email');
      return;
    }
    if (/[\r\n]/.test(to) || /[\r\n]/.test(subject)) {
      this.logger.error('refusing to send email with CRLF in recipient or subject');
      return;
    }
    const { error } = await this.client.emails.send({
      from: from ?? this.defaultFrom,
      to,
      subject,
      html,
    });
    if (error) {
      this.logger.error(`Resend error: ${error.message}`);
    }
  }
}
