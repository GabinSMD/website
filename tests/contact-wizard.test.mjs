// Tests of the contact questionnaire logic. Run from the repository root with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADDRESS, CONTEXT_MAX, MAILTO_MAX, stepsFor, buildMessage, mailtoHref, buildPayload, isEmail } from '../contact.js';

test('each need gets its own follow-up question, or none', () => {
  assert.deepEqual(stepsFor('outil'), ['besoin', 'outil', 'echeance', 'contexte', 'coordonnees']);
  assert.deepEqual(stepsFor('audit'), ['besoin', 'audit', 'echeance', 'contexte', 'coordonnees']);
  assert.deepEqual(stepsFor('wordpress'), ['besoin', 'domaine', 'echeance', 'contexte', 'coordonnees']);
  assert.deepEqual(stepsFor('hebergement'), ['besoin', 'echeance', 'contexte', 'coordonnees']);
  assert.deepEqual(stepsFor('autre'), ['besoin', 'echeance', 'contexte', 'coordonnees']);
});

test('an audit request lists the targets, the deadline and the context', () => {
  const message = buildMessage({
    besoin: { value: 'audit', label: 'Un audit de sécurité ou un test d’intrusion' },
    audit: { labels: ['Applications web et API', 'Réseau interne et Active Directory'] },
    echeance: { label: 'Dans 1 à 3 mois' },
    contexte: '  PME de 40 personnes.  '
  });
  assert.equal(message.subject, 'Demande – Audit de sécurité');
  assert.equal(message.body, [
    'Bonjour,',
    '',
    'Besoin : Un audit de sécurité ou un test d’intrusion',
    'À tester : Applications web et API, Réseau interne et Active Directory',
    'Échéance : Dans 1 à 3 mois',
    'Contexte : PME de 40 personnes.',
    '',
    '(Demande préparée depuis gabin-simond.fr)'
  ].join('\n'));
});

test('answers from a branch the visitor left are dropped', () => {
  const message = buildMessage({
    besoin: { value: 'hebergement', label: 'Sécurité et hébergement de vos services' },
    outil: { label: 'Ce n’est qu’une idée' },
    echeance: { label: 'Plus tard' }
  });
  assert.doesNotMatch(message.body, /Avancement/);
  assert.match(message.body, /Échéance : Plus tard/);
});

test('an audit with no target ticked says so, and the context is capped', () => {
  const message = buildMessage({
    besoin: { value: 'audit', label: 'Audit' },
    audit: { labels: [] },
    contexte: 'x'.repeat(CONTEXT_MAX + 50)
  });
  assert.match(message.body, /À tester : non précisé/);
  assert.ok(message.body.includes('Contexte : ' + 'x'.repeat(CONTEXT_MAX) + '\n'));
  assert.ok(!message.body.includes('x'.repeat(CONTEXT_MAX + 1)));
});

test('truncating the context never splits an emoji', () => {
  const message = buildMessage({ besoin: { value: 'autre', label: 'Autre chose' }, contexte: 'a'.repeat(CONTEXT_MAX - 1) + '🙂🙂' });
  assert.ok(message.body.includes('a'.repeat(CONTEXT_MAX - 1) + '🙂\n'));
  assert.doesNotThrow(() => mailtoHref(message));
});

test('the longest plain request stays under 2,000 characters as a mailto link', () => {
  const message = buildMessage({
    besoin: { value: 'audit', label: 'Un audit de sécurité ou un test d’intrusion' },
    audit: { labels: ['Applications web et API', 'Applications mobiles', 'Infrastructure exposée sur Internet', 'Réseau interne et Active Directory', 'Configuration du cloud et des postes'] },
    echeance: { label: 'Dans 1 à 3 mois' },
    contexte: 'Nous sommes une PME avec une application en ligne. '.repeat(20)
  });
  assert.ok(mailtoHref(message).length < 2000, String(mailtoHref(message).length));
});

test('the mailto link encodes the subject and uses CRLF line breaks', () => {
  const href = mailtoHref({ subject: 'Demande – Site WordPress', body: 'Bonjour,\n\nÉchéance : Plus tard & vite' });
  assert.ok(href.startsWith('mailto:' + ADDRESS + '?subject='));
  assert.equal(ADDRESS, 'contact@gabin-simond.fr');
  const params = new URLSearchParams(href.split('?')[1]);
  assert.equal(params.get('subject'), 'Demande – Site WordPress');
  assert.equal(params.get('body'), 'Bonjour,\r\n\r\nÉchéance : Plus tard & vite');
  assert.match(href, /%0D%0A%0D%0A/);
});

test('the mailto fallback is cut to stay under the limit, even with accents', () => {
  const message = buildMessage({
    besoin: { value: 'audit', label: 'Un audit de sécurité ou un test d’intrusion' },
    audit: { labels: ['Applications web et API', 'Applications mobiles', 'Infrastructure exposée sur Internet', 'Réseau interne et Active Directory', 'Configuration du cloud et des postes'] },
    echeance: { label: 'Dans 1 à 3 mois' },
    contexte: 'é'.repeat(CONTEXT_MAX)
  });
  const href = mailtoHref(message);
  assert.ok(href.length <= MAILTO_MAX, String(href.length));
  const body = new URLSearchParams(href.split('?')[1]).get('body');
  assert.ok(body.endsWith('…'));
  assert.ok(body.startsWith('Bonjour,'));
});

test('a short request is not cut', () => {
  const message = buildMessage({ besoin: { value: 'autre', label: 'Autre chose' }, contexte: 'Court.' });
  const body = new URLSearchParams(mailtoHref(message).split('?')[1]).get('body');
  assert.ok(!body.endsWith('…'));
  assert.match(body, /Contexte : Court\./);
});

test('the payload sent to the Worker carries the need, the contact and the request text', () => {
  const answers = { besoin: { value: 'outil', label: 'Un outil sur mesure' }, outil: { label: 'Ce n’est qu’une idée' } };
  const payload = buildPayload(answers, { email: ' jeanne@example.org ', name: ' Jeanne ', website: '' });
  assert.deepEqual(Object.keys(payload).sort(), ['body', 'email', 'name', 'need', 'website']);
  assert.equal(payload.need, 'outil');
  assert.equal(payload.email, 'jeanne@example.org');
  assert.equal(payload.name, 'Jeanne');
  assert.equal(payload.body, buildMessage(answers).body);
});

test('the page checks the address with the same rule as the Worker', async () => {
  const worker = await import('../worker/handler.js');
  for (const value of ['jeanne@example.org', 'a@b', 'a b@c.fr', 'nope', 'x@y.fr\nBcc: z@w.fr', 'a\u0000b@c.fr', 'é@c.fr', 'a@..fr']) {
    assert.equal(isEmail(value), worker.isEmail(value), value);
  }
});

test('the mailto cut keeps the start of the request with emoji or CJK text', () => {
  for (const ch of ['😀', '…', '漢']) {
    const message = buildMessage({ besoin: { value: 'outil', label: 'Un outil sur mesure' }, echeance: { label: 'Plus tard' }, contexte: ch.repeat(CONTEXT_MAX) });
    const href = mailtoHref(message);
    assert.ok(href.length <= MAILTO_MAX && href.length > MAILTO_MAX - 20, ch + ' ' + href.length);
    const body = new URLSearchParams(href.split('?')[1]).get('body');
    assert.match(body, /^Bonjour,/);
    assert.match(body, /Besoin : Un outil sur mesure/);
  }
});
