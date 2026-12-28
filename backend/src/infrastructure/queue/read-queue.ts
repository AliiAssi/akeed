import type { IReadQueue, ReadMessage } from './iread-queue.ts';

export class ReadQueue implements IReadQueue {
  constructor(private readonly queue: Queue<ReadMessage>) {}

  async add(invoiceId: number): Promise<void> {
    await this.queue.send({ invoice_id: invoiceId });
  }
}
