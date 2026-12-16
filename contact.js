// Questionnaire de contact : quelques questions à choix, puis une demande prête à envoyer par e-mail.
// Rien n'est envoyé ni stocké par le site : le visiteur ouvre sa messagerie ou copie le texte.
// Sans JavaScript, le questionnaire reste caché et les liens de contact habituels suffisent.

export const ADDRESS = 'contact@gabin-simond.fr';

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

// Assez court pour que le lien mailto reste sous la limite de certains clients mail (environ 2 000 caractères).
export const CONTEXT_MAX = 500;

// Les étapes du parcours, dans l'ordre, pour un besoin donné.
export function stepsFor(besoin) {
  var steps = ['besoin'];
  if (BRANCH[besoin]) steps.push(BRANCH[besoin]);
  steps.push('echeance', 'contexte');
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
    else if (answer && answer.labels) text = answer.labels.join(', ');
    else if (answer && answer.label) text = answer.label;
    if (text) lines.push(LINES[step] + ' : ' + text);
  });
  return {
    subject: 'Demande – ' + (SUBJECTS[besoin] || 'Contact'),
    body: ['Bonjour,', '', lines.join('\n'), '', '(Demande préparée depuis gabin-simond.fr)'].join('\n')
  };
}

export function mailtoHref(message, address) {
  var crlf = function (s) { return s.replace(/\r?\n/g, '\r\n'); };
  return 'mailto:' + (address || ADDRESS) +
    '?subject=' + encodeURIComponent(message.subject) +
    '&body=' + encodeURIComponent(crlf(message.body));
}

// ---------- Page ----------
function setup(root) {
  var answers = {};
  var history = ['besoin'];
  var steps = Array.prototype.slice.call(root.querySelectorAll('[data-step]'));
  var progress = root.querySelector('.wizard__progress');
  var preview = root.querySelector('.wizard__preview');
  var send = root.querySelector('.wizard__send');
  var status = root.querySelector('.wizard__status');
  var context = root.querySelector('#wizard-contexte');

  function current() { return history[history.length - 1]; }

  function refresh() {
    var message = buildMessage(answers);
    preview.textContent = 'Objet : ' + message.subject + '\n\n' + message.body;
    send.href = mailtoHref(message);
  }

  function show(step, focus) {
    steps.forEach(function (el) { el.hidden = el.dataset.step !== step; });
    // Le nombre d'étapes dépend du besoin : il n'est affiché qu'une fois le besoin choisi.
    progress.textContent = step === 'besoin' ? 'Étape 1' :
      'Étape ' + (stepsFor(answers.besoin.value).indexOf(step) + 1) + ' sur ' + stepsFor(answers.besoin.value).length;
    status.textContent = '';
    if (step === 'contexte') refresh();
    if (focus) root.querySelector('[data-step="' + step + '"]').focus();
  }

  function go(step) { history.push(step); show(step, true); }

  function next() {
    var path = stepsFor(answers.besoin.value);
    go(path[path.indexOf(current()) + 1]);
  }

  function choose(button) {
    var step = current();
    root.querySelectorAll('[data-step="' + step + '"] .wizard__choice').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b === button));
    });
    answers[step] = { value: button.dataset.value, label: button.textContent.trim() };
    next();
  }

  root.addEventListener('click', function (event) {
    var target = event.target.closest('button');
    if (!target || !root.contains(target)) return;
    if (target.classList.contains('wizard__choice')) choose(target);
    else if (target.classList.contains('wizard__next')) {
      var checked = root.querySelectorAll('[data-step="' + current() + '"] input:checked');
      answers[current()] = { labels: Array.prototype.map.call(checked, function (c) { return c.value; }) };
      next();
    } else if (target.classList.contains('wizard__back') && history.length > 1) {
      history.pop();
      show(current(), true);
    } else if (target.classList.contains('wizard__copy')) {
      var message = buildMessage(answers);
      var text = 'À : ' + ADDRESS + '\nObjet : ' + message.subject + '\n\n' + message.body;
      // Vider puis réécrire, pour qu'un lecteur d'écran annonce aussi un second clic.
      var say = function (msg) { status.textContent = ''; setTimeout(function () { status.textContent = msg; }, 50); };
      var done = function () { say('Demande copiée. Collez-la dans un e-mail à ' + ADDRESS + '.'); };
      var fail = function () { say('Copie impossible : sélectionnez le texte de la demande ci-dessus.'); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, fail);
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

  context.maxLength = CONTEXT_MAX;
  context.addEventListener('input', function () { answers.contexte = context.value; refresh(); });

  // Un lien « data-wizard-start » ouvre le questionnaire sur un besoin déjà choisi.
  document.querySelectorAll('[data-wizard-start]').forEach(function (link) {
    link.addEventListener('click', function (event) {
      var start = root.querySelector('[data-step="besoin"] [data-value="' + link.dataset.wizardStart + '"]');
      // Ctrl, Cmd ou Maj + clic : le visiteur veut le lien e-mail lui-même.
      if (!start || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      history = ['besoin'];
      choose(start); // le focus sur l'étape fait défiler jusqu'au questionnaire
    });
  });

  show('besoin', false);
  root.hidden = false;
  document.querySelectorAll('[data-wizard-alt]').forEach(function (el) { el.hidden = false; });
}

if (typeof document !== 'undefined') {
  var start = function () { var root = document.getElementById('demande'); if (root) setup(root); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}
