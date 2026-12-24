// Formulaire de contact : un besoin, un message, une adresse, puis la demande est envoyée directement.
// L'envoi passe par le Worker Cloudflare de /api/contact (dossier worker/), qui transmet un e-mail sans rien stocker.
// Si l'envoi échoue, le visiteur peut toujours ouvrir sa messagerie avec la demande pré-remplie, ou la copier.
// Sans JavaScript, le formulaire reste caché et les liens de contact habituels suffisent.

export const ADDRESS = 'contact@gabin-simond.fr';
export const ENDPOINT = '/api/contact';
// Au-delà, certains clients mail tronquent ou refusent le lien mailto de secours.
export const MAILTO_MAX = 2000;
export const MESSAGE_MAX = 1500;

// Objet de l'e-mail selon le besoin choisi : les mêmes clés que le Worker.
export const SUBJECTS = {
  outil: 'Outil sur mesure',
  audit: 'Audit de sécurité',
  wordpress: 'Site WordPress',
  hebergement: 'Sécurité et hébergement',
  autre: 'Autre demande'
};

// Sans besoin choisi, la demande part quand même, comme « autre ».
export function needOf(value) {
  return Object.prototype.hasOwnProperty.call(SUBJECTS, value) ? value : 'autre';
}

export function buildMessage(need, text) {
  var subject = SUBJECTS[needOf(need)];
  return {
    subject: 'Demande – ' + subject,
    body: ['Bonjour,', '', 'Besoin : ' + subject, '', Array.from(String(text || '').trim()).slice(0, MESSAGE_MAX).join('')].join('\n')
  };
}

// Lien mailto de secours. Le corps est raccourci un caractère à la fin à la fois (avec « … ») tant que le lien encodé
// dépasse MAILTO_MAX : un accent prend 6 caractères encodés, un emoji 12.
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
export function buildPayload(fields) {
  return {
    need: needOf(fields.need),
    email: String(fields.email || '').trim(),
    name: '',
    body: buildMessage(fields.need, fields.text).body,
    website: fields.website || ''
  };
}

// Même règle que le Worker : une adresse simple, sans espace.
export function isEmail(value) {
  return /^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(String(value || '').trim());
}

// ---------- Page ----------
function setup(form) {
  var text = form.querySelector('#demande-message');
  var email = form.querySelector('#demande-email');
  var trap = form.querySelector('#demande-hp');
  var send = form.querySelector('.form__send');
  var status = form.querySelector('.form__status');
  var fallback = form.querySelector('.form__fallback');
  var done = document.querySelector('.form__done');
  var sending = false;

  function need() {
    var checked = form.querySelector('input[name="besoin"]:checked');
    return checked ? checked.value : '';
  }

  // Vider puis réécrire, pour qu'un lecteur d'écran annonce aussi un message répété.
  function say(msg) { status.textContent = ''; setTimeout(function () { status.textContent = msg; }, 50); }

  // Le message d'erreur n'est relié au champ que lorsqu'il est affiché, sinon il serait lu en permanence.
  function showError(field, on) {
    var error = document.getElementById(field.id + '-error');
    var hint = field.dataset.hint || '';
    field.setAttribute('aria-invalid', String(on));
    field.setAttribute('aria-describedby', (on ? error.id + ' ' : '') + hint);
    if (!on && !hint) field.removeAttribute('aria-describedby');
    error.hidden = !on;
  }

  function isValid(field) { return field === email ? isEmail(email.value) : Boolean(field.value.trim()); }

  function resetSend() {
    send.removeAttribute('aria-disabled');
    send.textContent = 'Envoyer';
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (sending) return;
    var wrong = [text, email].filter(function (field) { var ok = isValid(field); showError(field, !ok); return !ok; });
    if (wrong.length) { wrong[0].focus(); return; }
    sending = true;
    // aria-disabled plutôt que disabled : le bouton garde le focus clavier pendant l'envoi.
    send.setAttribute('aria-disabled', 'true');
    send.textContent = 'Envoi en cours…';
    fallback.hidden = true;
    say('Envoi en cours…');
    var controller = window.AbortController ? new AbortController() : null;
    var timer = controller && setTimeout(function () { controller.abort(); }, 10000);
    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(buildPayload({ need: need(), text: text.value, email: email.value, website: trap.value })),
      signal: controller ? controller.signal : undefined
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok || !data.ok) throw new Error(data.error || String(response.status));
      });
    }).then(function () {
      form.hidden = true;
      done.hidden = false;
      done.focus();
    }).catch(function (error) {
      resetSend();
      if (error && error.message === 'email') { status.textContent = ''; showError(email, true); email.focus(); return; }
      send.focus();
      form.querySelector('.form__mailto').href = mailtoHref(buildMessage(need(), text.value));
      fallback.hidden = false;
      say('L’envoi n’a pas abouti.');
    }).then(function () {
      sending = false;
      if (timer) clearTimeout(timer);
    });
  });

  [text, email].forEach(function (field) {
    field.addEventListener('input', function () { if (field.getAttribute('aria-invalid') === 'true' && isValid(field)) showError(field, false); });
  });

  form.querySelector('.form__copy').addEventListener('click', function () {
    var message = buildMessage(need(), text.value);
    var copy = 'À : ' + ADDRESS + '\nObjet : ' + message.subject + '\n\n' + message.body;
    var fail = function () { say('Copie impossible. Écrivez-moi à ' + ADDRESS + '.'); };
    if (navigator.clipboard) navigator.clipboard.writeText(copy).then(function () { say('Demande copiée. Collez-la dans un e-mail à ' + ADDRESS + '.'); }, fail);
    else fail();
  });

  // Un lien « data-need » ouvre le formulaire sur un besoin déjà choisi.
  document.querySelectorAll('[data-need]').forEach(function (link) {
    link.addEventListener('click', function (event) {
      var radio = form.querySelector('input[value="' + link.dataset.need + '"]');
      // Ctrl, Cmd ou Maj + clic : le visiteur veut le lien lui-même. Demande déjà envoyée : le lien suffit.
      if (!radio || form.hidden || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      radio.checked = true;
      document.getElementById('contact').scrollIntoView();
      text.focus({ preventScroll: true });
    });
  });

  text.maxLength = MESSAGE_MAX;
  form.hidden = false;
}

if (typeof document !== 'undefined') {
  var start = function () { var form = document.getElementById('demande'); if (form) setup(form); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}
