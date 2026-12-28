import { type LogFields, type LogLevel, type LogSink, consoleSink } from '@akeed/shared/logging';
import type { IAlertRepository } from '../infrastructure/irepositories/ialert-repository.ts';

const MINUTES = 15;
const COLORS = { info: 0x46a758, warn: 0xf5a524, error: 0xe5484d };

/**
 * Sends the warnings and errors of our logs to a Discord channel: the first one at once, and after
 * that at most one every 15 minutes for the same problem, with how often it came back.
 */
export class Alerts {
  /** When the database is down, this at least stops one copy of the app from repeating itself. */
  private static readonly sentWithoutDatabase = new Map<string, number>();
  private readonly sending: Promise<void>[] = [];

  constructor(
    private readonly o: {
      alerts: IAlertRepository;
      webhookUrl: string;
      environment: string;
      requestId?: string | undefined;
      fetchImpl?: typeof fetch;
      sleep?: (seconds: number) => Promise<void>;
    },
  ) {}

  readonly sink: LogSink = (level, message, fields) => {
    if (level !== 'info' && this.o.webhookUrl) this.sending.push(this.handle(level, message, fields));
  };

  /** Wait for it after the answer, or Cloudflare stops us in the middle. */
  async flush(): Promise<void> {
    await Promise.all(this.sending.splice(0));
  }

  private async handle(level: LogLevel, message: string, fields: LogFields): Promise<void> {
    try {
      const repeats = await this.shouldSend([level, message, fields.code].filter(Boolean).join('|'));
      if (repeats !== null) await this.send(this.render(level, message, fields, repeats));
    } catch (error) {
      // Only to our own log: an alert about alerts would never end
      consoleSink('error', 'an alert could not be sent', { problem: (error as Error).message });
    }
  }

  /** null: it was sent a moment ago. Otherwise how often it came back since then. */
  private async shouldSend(problem: string): Promise<number | null> {
    const now = Date.now();
    const earlier = now - MINUTES * 60_000;
    try {
      return await this.o.alerts.count(problem, new Date(now).toISOString(), new Date(earlier).toISOString());
    } catch {
      const sent = Alerts.sentWithoutDatabase;
      if ((sent.get(problem) ?? 0) > earlier) return null;
      sent.set(problem, now);
      return 0;
    }
  }

  private render(level: LogLevel, message: string, fields: LogFields, repeats: number): object {
    const details = Object.entries(fields).map(([name, value]) => `${name}: ${String(value)}`);
    const text = details.join('\n').replaceAll('```', "'''").slice(0, 3000);
    const again = repeats ? `${repeats} more since the last alert. Latest:\n` : '';
    const about = { Level: level, Environment: this.o.environment, Request: this.o.requestId };
    return {
      allowed_mentions: { parse: [] },
      embeds: [
        {
          title: `akeed · ${repeats ? 'still happening: ' : ''}${message}`.slice(0, 250),
          description: again + (text && `\`\`\`\n${text}\n\`\`\``),
          color: COLORS[level],
          fields: Object.entries(about).flatMap(([name, value]) => (value ? [{ name, value, inline: true }] : [])),
          timestamp: new Date().toISOString(),
        },
      ],
    };
  }

  private async send(payload: object): Promise<void> {
    const wait = this.o.sleep ?? ((seconds) => new Promise((done) => setTimeout(done, seconds * 1000)));
    let status = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await (this.o.fetchImpl ?? fetch)(this.o.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'DiscordBot (akeed, 1)' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000),
      });
      status = response.status;
      if (status !== 429) break;
      await wait(Math.min(Number(response.headers.get('Retry-After')) || 1, 10));
    }
    if (status >= 300) throw new Error(`Discord answered ${status}`);
  }
}
