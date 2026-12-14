import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';

export type PaystackTransaction = { status: string; reference: string; amount: number; currency: string; customer?: { email?: string } };
export interface PaystackStore {
  startOnlinePayment(input: { school: string; student: string; invoice: string; amount: string; reference: string }): Promise<{ paymentId: string; currency: string } | null>;
  failOnlinePayment(reference: string): Promise<void>;
  getOnlinePayment(reference: string): Promise<{ paymentId: string; schoolId: string; studentId: string; invoiceId: string; amount: string; currency: string; status: string } | null>;
  confirmOnlinePayment(reference: string): Promise<'confirmed' | 'already_confirmed' | 'not_payable' | 'not_found'>;
  updateOnlinePaymentStatus(reference: string, status: 'failed'): Promise<void>;
}

type PaystackResponse<T> = { status: boolean; message: string; data: T };
export class PaystackService {
  constructor(private readonly store: PaystackStore, private readonly request: typeof fetch = fetch, private readonly webhookSecret = env.PAYSTACK_WEBHOOK_SECRET) {}

  private secret(): string {
    if (!env.PAYSTACK_SECRET_KEY || !env.PAYSTACK_CALLBACK_URL) throw new Error('PAYMENTS_NOT_CONFIGURED');
    return env.PAYSTACK_SECRET_KEY;
  }

  private async api<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await this.request(`https://api.paystack.co${path}`, {
      ...init, headers: { Authorization: `Bearer ${this.secret()}`, 'Content-Type': 'application/json', ...init?.headers },
    });
    const body = await response.json() as PaystackResponse<T>;
    if (!response.ok || !body.status) throw new Error('PAYSTACK_REQUEST_FAILED');
    return body.data;
  }

  async initialize(input: { school: string; student: string; invoice: string; amount: string; email: string }) {
    const amountKobo = toKobo(input.amount);
    if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) throw new Error('PAYMENT_AMOUNT_INVALID');
    const reference = `SP-${randomUUID()}`;
    const created = await this.store.startOnlinePayment({ ...input, reference });
    if (!created) throw new Error('INVOICE_NOT_PAYABLE');
    try {
      const data = await this.api<{ authorization_url: string; reference: string }>('/transaction/initialize', {
        method: 'POST', body: JSON.stringify({ email: input.email, amount: amountKobo, currency: created.currency, reference,
          callback_url: env.PAYSTACK_CALLBACK_URL, metadata: { schoolId: input.school, invoiceId: input.invoice } }),
      });
      if (data.reference !== reference || !data.authorization_url.startsWith('https://checkout.paystack.com/')) throw new Error('PAYSTACK_RESPONSE_INVALID');
      return { authorizationUrl: data.authorization_url, reference };
    } catch (error) {
      await this.store.failOnlinePayment(reference);
      throw error;
    }
  }

  async verify(reference: string, school: string, student: string) {
    const payment = await this.store.getOnlinePayment(reference);
    if (!payment || payment.schoolId !== school || payment.studentId !== student) throw new Error('PAYMENT_NOT_FOUND');
    if (payment.status === 'confirmed') return { status: 'confirmed', reference };
    const transaction = await this.api<PaystackTransaction>(`/transaction/verify/${encodeURIComponent(reference)}`);
    this.validateTransaction(transaction, payment, reference);
    if (transaction.status !== 'success') {
      if (transaction.status === 'failed' || transaction.status === 'abandoned') await this.store.updateOnlinePaymentStatus(reference, 'failed');
      return { status: transaction.status, reference };
    }
    const result = await this.store.confirmOnlinePayment(reference);
    if (result === 'not_found') throw new Error('PAYMENT_NOT_FOUND');
    return { status: result === 'not_payable' ? 'review' : 'confirmed', reference };
  }

  private validateTransaction(transaction: PaystackTransaction, payment: { amount: string; currency: string }, reference: string) {
    if (transaction.reference !== reference || transaction.currency !== payment.currency || transaction.amount !== toKobo(payment.amount)) throw new Error('PAYSTACK_TRANSACTION_MISMATCH');
  }

  async webhook(rawBody: Buffer, signature: string | undefined, paystackSignature?: string) {
    if (paystackSignature) {
      if (!this.webhookSecret) throw new Error('INVALID_PAYSTACK_SIGNATURE');
      const fields = new Map(paystackSignature.split(',').map((field) => { const index = field.indexOf('='); return index < 0 ? ['', ''] : [field.slice(0, index).trim(), field.slice(index + 1).trim()]; }));
      const timestamp = fields.get('t');
      const timestampNumber = Number(timestamp);
      if (!timestamp || !Number.isInteger(timestampNumber) || Math.abs(Math.floor(Date.now() / 1000) - timestampNumber) > 300) throw new Error('INVALID_PAYSTACK_SIGNATURE');
      const expected = createHmac('sha512', this.webhookSecret).update(`${timestamp}.`).update(rawBody).digest();
      const signatures = paystackSignature.split(',').filter((field) => field.trim().startsWith('v1=')).map((field) => field.trim().slice(3).split(':').at(-1) ?? '');
      const valid = signatures.some((value) => { const received = Buffer.from(value, 'hex'); return received.length === expected.length && timingSafeEqual(received, expected); });
      if (!valid) throw new Error('INVALID_PAYSTACK_SIGNATURE');
    } else {
      if (!signature) throw new Error('INVALID_PAYSTACK_SIGNATURE');
      const expected = createHmac('sha512', this.secret()).update(rawBody).digest();
      const received = Buffer.from(signature, 'hex');
      if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw new Error('INVALID_PAYSTACK_SIGNATURE');
    }
    const event = JSON.parse(rawBody.toString('utf8')) as { event?: string; data?: { reference?: string } };
    const reference = event.data?.reference;
    if (!reference || !['charge.success', 'charge.failed'].includes(event.event ?? '')) return { ignored: true };
    const payment = await this.store.getOnlinePayment(reference);
    if (!payment) return { ignored: true };
    if (event.event === 'charge.failed') { await this.store.updateOnlinePaymentStatus(reference, 'failed'); return { processed: true }; }
    const transaction = await this.api<PaystackTransaction>(`/transaction/verify/${encodeURIComponent(reference)}`);
    this.validateTransaction(transaction, payment, reference);
    if (transaction.status !== 'success') return { processed: false };
    const result = await this.store.confirmOnlinePayment(reference);
    return { processed: result === 'confirmed' || result === 'already_confirmed' };
  }
}

export function toKobo(amount: string): number {
  const [whole = '', fraction = ''] = amount.split('.');
  return Number(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0')));
}
