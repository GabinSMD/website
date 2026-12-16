// Tests of the contact questionnaire logic. Run from the repository root with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADDRESS, CONTEXT_MAX, stepsFor, buildMessage, mailtoHref } from '../contact.js';

test('each need gets its own follow-up question, or none', () => {
  assert.deepEqual(stepsFor('outil'), ['besoin', 'outil', 'echeance', 'contexte']);
  assert.deepEqual(stepsFor('audit'), ['besoin', 'audit', 'echeance', 'contexte']);
  assert.deepEqual(stepsFor('wordpress'), ['besoin', 'domaine', 'echeance', 'contexte']);
  assert.deepEqual(stepsFor('hebergement'), ['besoin', 'echeance', 'contexte']);
  assert.deepEqual(stepsFor('autre'), ['besoin', 'echeance', 'contexte']);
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

test('empty answers are left out and the context is capped', () => {
  const message = buildMessage({
    besoin: { value: 'audit', label: 'Audit' },
    audit: { labels: [] },
    contexte: 'x'.repeat(CONTEXT_MAX + 50)
  });
  assert.doesNotMatch(message.body, /À tester/);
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
