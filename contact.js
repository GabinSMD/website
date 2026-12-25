// Questionnaire de contact : quelques questions à choix, puis la demande est envoyée directement.
// L'envoi passe par le Worker Cloudflare de /api/contact (dossier worker/), qui transmet un e-mail sans rien stocker.
// Si l'envoi échoue, le visiteur peut toujours ouvrir sa messagerie avec la demande pré-remplie, ou la copier.
// Sans JavaScript, le questionnaire reste caché et les liens de contact habituels suffisent.

export const ADDRESS = 'contact@gabin-simond.fr';
export const ENDPOINT = '/api/contact';
// Au-delà, certains clients mail tronquent ou refusent le lien mailto de secours.
export const MAILTO_MAX = 2000;

// Objet de l'e-mail selon le besoin choisi.
export const SUBJECTS = {
  outil: 'Outil sur mesure',
  audit: 'Audit de sécurité',
  wordpress: 'Site WordPress',
  hebergement: 'Sécurité et hébergement',
  autre: 'Autre demande'
};

// Question complémentaire selon le besoin ; les autres besoins passent directement à l'échéance.
export const BRANCH = { outil: 'outil', audit: 'audit', wordpress: 'domaine' };

// Libellé de chaque réponse dans l'e-mail.
export const LINES = {
  besoin: 'Besoin',
  outil: 'Avancement',
  audit: 'À tester',
  domaine: 'Nom de domaine',
  echeance: 'Échéance',
  contexte: 'Contexte'
};

export const CONTEXT_MAX = 500;

// Les étapes du parcours, dans l'ordre, pour un besoin donné.
export function stepsFor(besoin) {
  var steps = ['besoin'];
  if (BRANCH[besoin]) steps.push(BRANCH[besoin]);
  steps.push('echeance', 'contexte', 'coordonnees');
  return steps;
}

// answers : { besoin: { value, label }, outil: { label }, audit: { labels: [] }, ..., contexte: '' }
// Seules les réponses des étapes du parcours actuel sont reprises : changer de besoin efface la branche quittée.
export function buildMessage(answers) {
  var besoin = answers.besoin ? answers.besoin.value : '';
  var lines = [];
  stepsFor(besoin).forEach(function (step) {
    var answer = answers[step];
    var text = '';
    if (step === 'contexte') text = Array.from(String(answer || '').trim()).slice(0, CONTEXT_MAX).join('');
    else if (answer && answer.labels) text = answer.labels.length ? answer.labels.join(', ') : 'non précisé';
    else if (answer && answer.label) text = answer.label;
    if (text) lines.push(LINES[step] + ' : ' + text);
  });
  return {
    subject: 'Demande – ' + (SUBJECTS[besoin] || 'Contact'),
    body: ['Bonjour,', '', lines.join('\n'), '', '(Demande préparée depuis gabin-simond.fr)'].join('\n')
  };
}

// Lien mailto de secours. Le corps est raccourci un caractère à la fin à la fois (avec « … ») tant que le lien encodé
// dépasse MAILTO_MAX : un accent prend 6 caractères encodés, un emoji 12. Le corps fait au plus ~1 000 caractères.
export function mailtoHref(message, address) {
  var crlf = function (s) { return s.replace(/\r?\n/g, '\r\n'); };
  var head = 'mailto:' + (address || ADDRESS) + '?subject=' + encodeURIComponent(message.subject) + '&body=';
  var chars = Array.from(message.body);
  var href = head + encodeURIComponent(crlf(message.body));
  while (href.length > MAILTO_MAX && chars.length) {
    chars.pop();
    href = head + encodeURIComponent(crlf(chars.join('') + '…'));
  }
  return href;
}

// Données envoyées au Worker. « website » est le champ piège, caché aux personnes et rempli par les robots.
export function buildPayload(answers, contact) {
  return {
    need: answers.besoin ? answers.besoin.value : '',
    email: String(contact.email || '').trim(),
    name: String(contact.name || '').trim(),
    body: buildMessage(answers).body,
    website: contact.website || ''
  };
}

// Même règle que le Worker : une adresse simple, sans espace.
export function isEmail(value) {
  return /^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(String(value || '').trim());
}

// ---------- Page ----------
function setup(root) {
  var answers = {};
  var path = ['besoin']; // les étapes parcourues, la dernière est affichée
  var visit = String(Date.now()); // reconnaît les entrées d'historique de cette page, pas celles d'avant un rechargement
  var steps = Array.prototype.slice.call(root.querySelectorAll('[data-step]'));
  var progress = root.querySelector('.wizard__progress');
  var bar = root.querySelector('.wizard__bar');
  var preview = root.querySelector('.wizard__preview');
  var mailto = root.querySelector('.wizard__mailto');
  var send = root.querySelector('.wizard__send');
  var status = root.querySelector('.wizard__status');
  var context = root.querySelector('#wizard-contexte');
  var counter = root.querySelector('#wizard-count');
  var email = root.querySelector('#wizard-email');
  var emailError = root.querySelector('#wizard-email-error');
  var name = root.querySelector('#wizard-name');
  var trap = root.querySelector('#wizard-hp');
  var done = root.querySelector('.wizard__done');
  var sending = false;

  function current() { return path[path.length - 1]; }

  function refresh() {
    var message = buildMessage(answers);
    preview.textContent = 'Objet : ' + message.subject + '\n\n' + message.body;
    mailto.href = mailtoHref(message);
  }

  function show(step, focus) {
    steps.forEach(function (el) { el.hidden = el.dataset.step !== step; });
    done.hidden = true;
    progress.hidden = bar.hidden = false;
    if (!sending) resetSend();
    // Le nombre exact d'étapes dépend du besoin : il n'est connu qu'une fois le besoin choisi.
    progress.textContent = step === 'besoin' ? 'Étape 1 sur 4 ou 5' :
      'Étape ' + (stepsFor(answers.besoin.value).indexOf(step) + 1) + ' sur ' + stepsFor(answers.besoin.value).length;
    bar.max = step === 'besoin' ? 5 : stepsFor(answers.besoin.value).length;
    bar.value = path.length;
    status.textContent = '';
    if (step === 'coordonnees') refresh();
    if (focus) root.querySelector('[data-step="' + step + '"]').focus();
  }

  // Chaque question a son entrée dans l'historique : le bouton « retour » du navigateur revient à la précédente.
  // « chained » : l'entrée juste avant celle-ci est bien la question précédente.
  function state(chained) { return { visit: visit, path: path, besoin: answers.besoin, chained: chained }; }

  function known(entry) { return Boolean(entry && entry.visit === visit); }

  function go(step) {
    // La page où le questionnaire commence devient l'entrée de la première question.
    if (!known(window.history.state)) window.history.replaceState(state(false), '');
    path = path.concat(step);
    window.history.pushState(state(true), '');
    show(step, true);
  }

  function next() {
    var all = stepsFor(answers.besoin.value);
    go(all[all.indexOf(current()) + 1]);
  }

  function back() {
    var entry = window.history.state;
    if (known(entry) && entry.chained) {
      window.history.back();
      return;
    }
    // Le visiteur a suivi un lien de la page entre-temps : l'entrée précédente n'est pas la question précédente.
    path = path.slice(0, -1);
    window.history.pushState(state(false), '');
    show(current(), true);
  }

  window.addEventListener('popstate', function (event) {
    // Un simple lien vers une section déclenche aussi « popstate », sans état : le questionnaire ne bouge pas.
    if (!known(event.state)) return;
    var before = current();
    path = event.state.path;
    if (event.state.besoin) {
      answers.besoin = event.state.besoin;
      press('besoin', answers.besoin.value);
    }
    if (current() === before) return;
    show(current(), false);
    // Le navigateur rétablit lui-même la position de la page.
    root.querySelector('[data-step="' + current() + '"]').focus({ preventScroll: true });
  });

  function press(step, value) {
    root.querySelectorAll('[data-step="' + step + '"] .wizard__choice').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.value === value));
    });
  }

  function choose(button) {
    var step = current();
    press(step, button.dataset.value);
    answers[step] = { value: button.dataset.value, label: button.textContent.trim() };
    next();
  }

  root.addEventListener('click', function (event) {
    var target = event.target.closest('button');
    if (!target || !root.contains(target)) return;
    if (target.classList.contains('wizard__choice')) choose(target);
    else if (target.classList.contains('wizard__next')) {
      if (current() === 'audit') {
        var checked = root.querySelectorAll('[data-step="audit"] input:checked');
        answers.audit = { labels: Array.prototype.map.call(checked, function (c) { return c.value; }) };
      }
      next();
    } else if (target === send) submit(); else if (target.classList.contains('wizard__back') && path.length > 1) back();
    else if (target.classList.contains('wizard__copy')) {
      var message = buildMessage(answers);
      var text = 'À : ' + ADDRESS + '\nObjet : ' + message.subject + '\n\n' + message.body;
      var copied = function () { say('Demande copiée. Collez-la dans un e-mail à ' + ADDRESS + '.'); };
      var fail = function () { root.querySelector('.wizard__recap').open = true; say('Copie impossible : sélectionnez le texte de la demande ci-dessus.'); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(copied, fail);
      else fail();
    }
  });

  // « Je ne sais pas encore » exclut les autres cases, et inversement.
  root.addEventListener('change', function (event) {
    var box = event.target;
    if (box.type !== 'checkbox' || !box.checked) return;
    var unsure = box.hasAttribute('data-unsure');
    root.querySelectorAll('[data-step="audit"] input[type="checkbox"]').forEach(function (other) {
      if (other !== box && other.hasAttribute('data-unsure') !== unsure) other.checked = false;
    });
  });

  // Vider puis réécrire, pour qu'un lecteur d'écran annonce aussi un message répété.
  function say(msg) { status.textContent = ''; setTimeout(function () { status.textContent = msg; }, 50); }

  function showEmailError(on) {
    email.setAttribute('aria-invalid', String(on));
    // Le message n'est relié au champ que lorsqu'il est affiché, sinon il serait lu en permanence.
    if (on) email.setAttribute('aria-describedby', 'wizard-email-error');
    else email.removeAttribute('aria-describedby');
    emailError.hidden = !on;
  }

  function resetSend() {
    send.removeAttribute('aria-disabled');
    send.textContent = 'Envoyer ma demande';
  }

  function submit() {
    if (sending) return;
    if (!isEmail(email.value)) { showEmailError(true); email.focus(); return; }
    showEmailError(false);
    sending = true;
    // aria-disabled plutôt que disabled : le bouton garde le focus clavier pendant l'envoi.
    send.setAttribute('aria-disabled', 'true');
    send.textContent = 'Envoi en cours…';
    say('Envoi en cours…');
    var controller = window.AbortController ? new AbortController() : null;
    var timer = controller && setTimeout(function () { controller.abort(); }, 10000);
    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(buildPayload(answers, { email: email.value, name: name.value, website: trap.value })),
      signal: controller ? controller.signal : undefined
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok || !data.ok) throw new Error(data.error || String(response.status));
      });
    }).then(function () {
      steps.forEach(function (el) { el.hidden = true; });
      progress.hidden = bar.hidden = true;
      status.textContent = '';
      resetSend();
      done.hidden = false;
      done.focus();
    }).catch(function (error) {
      resetSend();
      send.focus();
      if (error && error.message === 'email') { showEmailError(true); email.focus(); return; }
      say('L’envoi n’a pas abouti. Envoyez votre demande depuis votre messagerie, ou copiez-la, avec les liens ci-dessous.');
    }).then(function () {
      sending = false;
      if (timer) clearTimeout(timer);
    });
  }

  // Entrée dans un champ des coordonnées envoie la demande, comme dans un formulaire.
  [email, name].forEach(function (field) {
    field.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); submit(); }
    });
  });

  email.addEventListener('input', function () { if (email.getAttribute('aria-invalid') === 'true' && isEmail(email.value)) showEmailError(false); });

  context.maxLength = CONTEXT_MAX;
  function count() { counter.textContent = Array.from(context.value).length + ' / ' + CONTEXT_MAX; }
  context.addEventListener('input', function () { answers.contexte = context.value; count(); });
  count();

  // Un lien « data-wizard-start » ouvre le questionnaire sur un besoin déjà choisi.
  document.querySelectorAll('[data-wizard-start]').forEach(function (link) {
    link.addEventListener('click', function (event) {
      var start = root.querySelector('[data-step="besoin"] [data-value="' + link.dataset.wizardStart + '"]');
      // Ctrl, Cmd ou Maj + clic : le visiteur veut le lien e-mail lui-même.
      if (!start || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      path = ['besoin'];
      // Défiler avant de créer les entrées d'historique : « Retour » reste alors au questionnaire,
      // et un retour de plus ramène à l'endroit de la page où se trouvait le lien.
      window.history.pushState(state(false), '');
      root.scrollIntoView({ block: 'center', behavior: 'instant' });
      choose(start);
    });
  });

  show('besoin', false);
  root.hidden = false;
}

if (typeof document !== 'undefined') {
  var start = function () { var root = document.getElementById('demande'); if (root) setup(root); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}
