// Tests of the contact form logic. Run from the repository root with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADDRESS, MESSAGE_MAX, MAILTO_MAX, SUBJECTS, needOf, buildMessage, mailtoHref, buildPayload, isEmail } from '../contact.js';

test('the page and the Worker know the same needs', async () => {
  const worker = await import('../worker/handler.js');
  assert.deepEqual(SUBJECTS, worker.SUBJECTS);
});

test('no need, or an unknown one, is sent as another request', () => {
  assert.equal(needOf('audit'), 'audit');
  for (const value of ['', undefined, 'inconnu', 'toString']) assert.equal(needOf(value), 'autre');
});

test('the message carries the need and the trimmed text', () => {
  const message = buildMessage('audit', '  PME de 40 personnes.  ');
  assert.equal(message.subject, 'Demande – Audit de sécurité');
  assert.equal(message.body, ['Bonjour,', '', 'Besoin : Audit de sécurité', '', 'PME de 40 personnes.'].join('\n'));
});

test('the text is capped, without splitting an emoji', () => {
  const message = buildMessage('autre', 'a'.repeat(MESSAGE_MAX - 1) + '🙂🙂');
  assert.ok(message.body.endsWith('\n' + 'a'.repeat(MESSAGE_MAX - 1) + '🙂'));
  assert.doesNotThrow(() => mailtoHref(message));
});

test('the mailto link encodes the subject and uses CRLF line breaks', () => {
  const href = mailtoHref({ subject: 'Demande – Site WordPress', body: 'Bonjour,\n\nPlus tard & vite' });
  assert.ok(href.startsWith('mailto:' + ADDRESS + '?subject='));
  assert.equal(ADDRESS, 'contact@gabin-simond.fr');
  const params = new URLSearchParams(href.split('?')[1]);
  assert.equal(params.get('subject'), 'Demande – Site WordPress');
  assert.equal(params.get('body'), 'Bonjour,\r\n\r\nPlus tard & vite');
  assert.match(href, /%0D%0A%0D%0A/);
});

test('the mailto fallback stays under the limit and keeps the start, with accents, emoji or CJK text', () => {
  for (const ch of ['é', '😀', '…', '漢']) {
    const href = mailtoHref(buildMessage('outil', ch.repeat(MESSAGE_MAX)));
    assert.ok(href.length <= MAILTO_MAX && href.length > MAILTO_MAX - 20, ch + ' ' + href.length);
    const body = new URLSearchParams(href.split('?')[1]).get('body');
    assert.match(body, /^Bonjour,/);
    assert.match(body, /Besoin : Outil sur mesure/);
    assert.ok(body.endsWith('…'));
  }
});

test('a short request is not cut', () => {
  const body = new URLSearchParams(mailtoHref(buildMessage('autre', 'Court.')).split('?')[1]).get('body');
  assert.ok(body.endsWith('Court.'));
});

test('the Worker accepts the payload, and the trap field is passed on', async () => {
  const worker = await import('../worker/handler.js');
  const payload = buildPayload({ need: 'outil', text: 'é'.repeat(MESSAGE_MAX), email: ' jeanne@example.org ' });
  assert.deepEqual(Object.keys(payload).sort(), ['body', 'email', 'name', 'need', 'website']);
  const checked = worker.validate(payload);
  assert.equal(checked.ok, true);
  assert.equal(checked.data.email, 'jeanne@example.org');
  assert.equal(checked.data.body, payload.body);
  assert.equal(worker.validate(buildPayload({ text: 'a', email: 'a@b.fr', website: 'x' })).error, 'spam');
});

test('the page checks the address with the same rule as the Worker', async () => {
  const worker = await import('../worker/handler.js');
  for (const value of ['jeanne@example.org', 'a@b', 'a b@c.fr', 'nope', 'x@y.fr\nBcc: z@w.fr', 'a\u0000b@c.fr', 'é@c.fr', 'a@..fr']) {
    assert.equal(isEmail(value), worker.isEmail(value), value);
  }
});
