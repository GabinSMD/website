// Tests of the contact Worker logic. Run from the repository root with: node --test
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { validate, isEmail, cleanText, buildMime, handle, limiterKey, LIMITS } from '../worker/handler.js';

const ENV = { ALLOWED_ORIGIN: 'https://gabin-simond.fr', FROM_ADDRESS: 'envoi@formulaire.gabin-simond.fr', TO_ADDRESS: 'contact@gabin-simond.fr' };
const GOOD = { need: 'audit', email: 'jeanne@example.org', name: 'Jeanne', body: 'Besoin : Audit\nÉchéance : Plus tard', website: '' };

function request(payload, { origin = ENV.ALLOWED_ORIGIN, method = 'POST', type = 'application/json' } = {}) {
  return new Request('https://gabin-simond.fr/api/contact', {
    method,
    headers: { origin, 'content-type': type },
    body: method === 'POST' ? (typeof payload === 'string' ? payload : JSON.stringify(payload)) : undefined
  });
}

function envWith(sent, extra = {}) {
  return { ...ENV, LIMITER: { limit: async () => ({ success: true }) }, SEND_EMAIL: { send: async (message) => { sent.push(message); } }, ...extra };
}

const wrap = (from, to, raw) => ({ from, to, raw });

test('addresses are checked strictly', () => {
  assert.ok(isEmail('a.b+c@example.co.uk'));
  for (const bad of ['', 'no-at', 'a@b', 'a b@c.fr', 'a@b.fr\r\nBcc: x@y.fr', '<a@b.fr>', 'x'.repeat(250) + '@b.fr', 'a\u0000b@c.fr', 'a\u0001@c.fr', 'é@c.fr', 'a@..fr', 'a@b..fr']) {
    assert.equal(isEmail(bad), false, bad);
  }
});

test('text is cleaned of control characters and capped', () => {
  assert.equal(cleanText('a\u0007b\r\nc\u0000', 10), 'ab\nc');
  assert.equal(Array.from(cleanText('é'.repeat(5000), LIMITS.body)).length, LIMITS.body);
});

test('validation accepts a good request and rejects the rest', () => {
  assert.deepEqual(validate(GOOD), { ok: true, data: { need: 'audit', email: 'jeanne@example.org', name: 'Jeanne', body: GOOD.body } });
  assert.equal(validate({ ...GOOD, need: 'hack' }).error, 'invalid');
  assert.equal(validate({ ...GOOD, email: 'nope' }).error, 'email');
  assert.equal(validate({ ...GOOD, body: '   ' }).error, 'invalid');
  assert.equal(validate({ ...GOOD, website: 'http://spam' }).error, 'spam');
  assert.equal(validate({ ...GOOD, name: 'a\nb' }).data.name, 'a b');
});

test('the e-mail headers cannot be injected and the body is base64 UTF-8', () => {
  const mime = buildMime({ need: 'audit', email: 'jeanne@example.org', name: 'Jeanne\nBcc: x', body: 'Échéance' },
    { from: ENV.FROM_ADDRESS, to: ENV.TO_ADDRESS, now: new Date('2026-12-17T08:00:00Z'), id: 'abc' });
  const [head, body] = mime.split('\r\n\r\n');
  assert.match(head, /^Reply-To: <jeanne@example\.org>$/m);
  assert.match(head, /^To: <contact@gabin-simond\.fr>$/m);
  assert.match(head, /^Subject: =\?UTF-8\?B\?/m);
  assert.match(head, /^Message-ID: <abc@formulaire\.gabin-simond\.fr>$/m);
  assert.doesNotMatch(head, /Bcc/);
  const decoded = new TextDecoder().decode(Uint8Array.from(atob(body.replace(/\r\n/g, '')), (c) => c.charCodeAt(0)));
  assert.match(decoded, /Échéance/);
  const subject = head.match(/^Subject: =\?UTF-8\?B\?(.+)\?=$/m)[1];
  assert.equal(new TextDecoder().decode(Uint8Array.from(atob(subject), (c) => c.charCodeAt(0))), 'Demande – Audit de sécurité');
});

test('a good request sends one e-mail to the configured address', async () => {
  const sent = [];
  const response = await handle(request(GOOD), envWith(sent), wrap);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'contact@gabin-simond.fr');
  assert.match(sent[0].raw, /Reply-To: <jeanne@example\.org>/);
});

test('wrong method, origin, type, size or JSON are refused without sending', async () => {
  const sent = [];
  const env = envWith(sent);
  assert.equal((await handle(request(null, { method: 'GET' }), env, wrap)).status, 405);
  assert.equal((await handle(request(GOOD, { origin: 'https://evil.example' }), env, wrap)).status, 403);
  assert.equal((await handle(request(GOOD, { type: 'text/plain' }), env, wrap)).status, 415);
  assert.equal((await handle(request('{bad json'), env, wrap)).status, 400);
  assert.equal((await handle(request({ ...GOOD, body: 'x'.repeat(20000) }), env, wrap)).status, 413);
  assert.equal((await handle(request({ ...GOOD, email: 'nope' }), env, wrap)).status, 400);
  assert.equal(sent.length, 0);
});

test('a filled honeypot looks like a success but sends nothing', async () => {
  const sent = [];
  const response = await handle(request({ ...GOOD, website: 'spam' }), envWith(sent), wrap);
  assert.equal(response.status, 200);
  assert.equal(sent.length, 0);
});

test('the rate limiter and a failed send are reported', async () => {
  const sent = [];
  const limited = envWith(sent, { LIMITER: { limit: async () => ({ success: false }) } });
  assert.equal((await handle(request(GOOD), limited, wrap)).status, 429);
  const broken = { ...ENV, LIMITER: { limit: async () => ({ success: true }) }, SEND_EMAIL: { send: async () => { throw new Error('down'); } } };
  const logged = mock.method(console, 'error', () => {});
  try {
    assert.equal((await handle(request(GOOD), broken, wrap)).status, 502);
  } finally {
    logged.mock.restore();
  }
  assert.equal(sent.length, 0);
  // The failure is logged, without any visitor data.
  assert.equal(logged.mock.callCount(), 1);
  const line = logged.mock.calls[0].arguments.join(' ');
  assert.match(line, /down/);
  for (const value of [GOOD.email, GOOD.name, GOOD.body]) assert.ok(!line.includes(value), value);
});

test('without the rate limiter binding, nothing is sent (fail closed)', async () => {
  const sent = [];
  const env = { ...ENV, SEND_EMAIL: { send: async (m) => { sent.push(m); } } };
  assert.equal((await handle(request(GOOD), env, wrap)).status, 503);
  assert.equal(sent.length, 0);
});

test('a missing origin or an announced oversized body is refused before reading', async () => {
  const sent = [];
  const env = envWith(sent);
  const noOrigin = new Request('https://gabin-simond.fr/api/contact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(GOOD) });
  assert.equal((await handle(noOrigin, env, wrap)).status, 403);
  const big = new Request('https://gabin-simond.fr/api/contact', { method: 'POST', headers: { origin: ENV.ALLOWED_ORIGIN, 'content-type': 'application/json', 'content-length': '5000000' }, body: JSON.stringify(GOOD) });
  assert.equal((await handle(big, env, wrap)).status, 413);
  assert.equal(sent.length, 0);
});

test('the rate limit key groups IPv6 addresses by /64', () => {
  assert.equal(limiterKey('203.0.113.7'), '203.0.113.7');
  assert.equal(limiterKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), '2001:db8:1:2::/64');
  assert.equal(limiterKey('2001:db8:1:2::5'), '2001:db8:1:2::/64');
  assert.equal(limiterKey('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(limiterKey(null), 'unknown');
});
