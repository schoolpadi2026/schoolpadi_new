import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { env } from '../config/env.js';
import { PaystackService, toKobo, type PaystackStore } from '../portals/paystack.js';

class FakeStore implements PaystackStore {
  status = 'pending';
  initialized: unknown = null;
  failed = false;
  confirmations = 0;
  result: 'confirmed' | 'already_confirmed' | 'not_payable' | 'not_found' = 'confirmed';
  async startOnlinePayment(input: { school: string; student: string; invoice: string; amount: string; reference: string }) { this.initialized = input; return { paymentId: 'payment-1', currency: 'NGN' }; }
  async failOnlinePayment() { this.failed = true; }
  async getOnlinePayment(reference: string) { return reference === 'SP-test-reference' ? { paymentId: 'payment-1', schoolId: 'school-1', studentId: 'student-1', invoiceId: 'invoice-1', amount: '125.50', currency: 'NGN', status: this.status } : null; }
  async confirmOnlinePayment() { this.confirmations++; if (this.result === 'confirmed' || this.result === 'already_confirmed') this.status = 'confirmed'; return this.result; }
  async updateOnlinePaymentStatus(_reference: string, status: 'failed') { this.status = status; }
}

const remote = (data: unknown, status = 200): Response => new Response(JSON.stringify({ status: status < 400, message: 'ok', data }), { status, headers: { 'content-type': 'application/json' } });
const success = { status: 'success', reference: 'SP-test-reference', amount: 12550, currency: 'NGN' };

test('naira conversion uses integer kobo without floating point rounding', () => {
  assert.equal(toKobo('125.50'), 12550);
  assert.equal(toKobo('0.01'), 1);
  assert.equal(toKobo('125'), 12500);
});

test('initialization creates pending reservation and returns Paystack checkout URL/reference', async () => {
  const store = new FakeStore();
  const service = new PaystackService(store, async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as { amount: number; reference: string; email: string };
    assert.equal(body.amount, 12550); assert.equal(body.email, 'student@example.test');
    return remote({ authorization_url: 'https://checkout.paystack.com/access', reference: body.reference });
  });
  const result = await service.initialize({ school: 'school-1', student: 'student-1', invoice: 'invoice-1', amount: '125.50', email: 'student@example.test' });
  assert.match(result.reference, /^SP-/);
  assert.equal(result.authorizationUrl, 'https://checkout.paystack.com/access');
  assert.equal((store.initialized as { amount: string }).amount, '125.50');
  assert.equal(store.failed, false);
});

test('initialization failure marks reserved transaction failed', async () => {
  const store = new FakeStore();
  const service = new PaystackService(store, async () => remote({}, 500));
  await assert.rejects(service.initialize({ school: 'school-1', student: 'student-1', invoice: 'invoice-1', amount: '125.50', email: 'student@example.test' }), /PAYSTACK_REQUEST_FAILED/);
  assert.equal(store.failed, true);
});

test('verification confirms only matching successful transaction and repeats safely', async () => {
  const store = new FakeStore();
  const service = new PaystackService(store, async () => remote(success));
  assert.deepEqual(await service.verify('SP-test-reference', 'school-1', 'student-1'), { status: 'confirmed', reference: 'SP-test-reference' });
  assert.equal(store.confirmations, 1);
  store.status = 'confirmed';
  assert.deepEqual(await service.verify('SP-test-reference', 'school-1', 'student-1'), { status: 'confirmed', reference: 'SP-test-reference' });
  assert.equal(store.confirmations, 1);
});

test('verification rejects ownership, amount and currency mismatches', async () => {
  const store = new FakeStore();
  const service = new PaystackService(store, async () => remote(success));
  await assert.rejects(service.verify('SP-test-reference', 'other-school', 'student-1'), /PAYMENT_NOT_FOUND/);
  const wrongAmount = new PaystackService(store, async () => remote({ ...success, amount: 12549 }));
  await assert.rejects(wrongAmount.verify('SP-test-reference', 'school-1', 'student-1'), /PAYSTACK_TRANSACTION_MISMATCH/);
  const wrongCurrency = new PaystackService(store, async () => remote({ ...success, currency: 'USD' }));
  await assert.rejects(wrongCurrency.verify('SP-test-reference', 'school-1', 'student-1'), /PAYSTACK_TRANSACTION_MISMATCH/);
});

test('verification leaves pending transactions unconfirmed and fails declined payments', async () => {
  const store = new FakeStore();
  const pending = new PaystackService(store, async () => remote({ ...success, status: 'pending' }));
  assert.equal((await pending.verify('SP-test-reference', 'school-1', 'student-1')).status, 'pending');
  assert.equal(store.confirmations, 0);
  const failed = new PaystackService(store, async () => remote({ ...success, status: 'abandoned' }));
  assert.equal((await failed.verify('SP-test-reference', 'school-1', 'student-1')).status, 'abandoned');
  assert.equal(store.status, 'failed');
});

test('webhook verifies HMAC SHA-512, rejects invalid signatures and confirms matching events', async () => {
  const store = new FakeStore();
  const service = new PaystackService(store, async () => remote(success));
  const body = Buffer.from(JSON.stringify({ event: 'charge.success', data: { reference: 'SP-test-reference' } }));
  const signature = createHmac('sha512', env.PAYSTACK_SECRET_KEY!).update(body).digest('hex');
  await assert.rejects(service.webhook(body, 'bad-signature'), /INVALID_PAYSTACK_SIGNATURE/);
  assert.deepEqual(await service.webhook(body, signature), { processed: true });
  assert.equal(store.confirmations, 1);
  store.status = 'confirmed';
  assert.deepEqual(await service.webhook(body, signature), { processed: true });
});

test('new Paystack-Signature format validates timestamped webhook secret signatures', async () => {
  const store = new FakeStore();
  const service = new PaystackService(store, async () => remote(success), 'whsec_test_secret');
  const body = Buffer.from(JSON.stringify({ event: 'charge.success', data: { reference: 'SP-test-reference' } }));
  const timestampNumber = Math.floor(Date.now() / 1000);
  const timestamp = String(timestampNumber);
  const secret = 'whsec_test_secret';
  const signature = createHmac('sha512', secret).update(`${timestamp}.`).update(body).digest('hex');
  assert.deepEqual(await service.webhook(body, undefined, `t=${timestamp},v1=whk_test:${signature}`), { processed: true });
  await assert.rejects(service.webhook(body, undefined, `t=${timestampNumber - 301},v1=whk_test:${signature}`), /INVALID_PAYSTACK_SIGNATURE/);
});

test('failed webhook updates pending state and unrelated webhook references are ignored', async () => {
  const store = new FakeStore();
  const service = new PaystackService(store, async () => { throw new Error('unexpected API request'); });
  const failedBody = Buffer.from(JSON.stringify({ event: 'charge.failed', data: { reference: 'SP-test-reference' } }));
  const failedSignature = createHmac('sha512', env.PAYSTACK_SECRET_KEY!).update(failedBody).digest('hex');
  assert.deepEqual(await service.webhook(failedBody, failedSignature), { processed: true });
  assert.equal(store.status, 'failed');
  const unknownBody = Buffer.from(JSON.stringify({ event: 'charge.success', data: { reference: 'SP-unknown-reference' } }));
  const unknownSignature = createHmac('sha512', env.PAYSTACK_SECRET_KEY!).update(unknownBody).digest('hex');
  assert.deepEqual(await service.webhook(unknownBody, unknownSignature), { ignored: true });
});
