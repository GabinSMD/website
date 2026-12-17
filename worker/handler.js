// Contact Worker logic, kept free of Cloudflare-only imports so it can be tested with Node.
// It receives the questionnaire answers as JSON, checks them and sends one plain-text e-mail.
// Nothing is stored: the request only exists in the e-mail that reaches the site owner.

export const LIMITS = { body: 4000, email: 254, name: 100 };

// The subject is chosen from this list only, never taken from the request.
export const SUBJECTS = {
  outil: 'Outil sur mesure',
  audit: 'Audit de sécurité',
  wordpress: 'Site WordPress',
  hebergement: 'Sécurité et hébergement',
  autre: 'Autre demande'
};

// Strict ASCII address: printable local part without quotes or brackets, a domain made of
// non-empty labels. No control character, space or non-ASCII byte can reach the Reply-To header.
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

export function isEmail(value) {
  return typeof value === 'string' && value.length <= LIMITS.email && EMAIL_RE.test(value);
}

// Removes control characters except line breaks and tabs, normalises line breaks.
export function cleanText(value, max) {
  return Array.from(String(value || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ''))
    .slice(0, max).join('').trim();
}

// Checks the JSON sent by the page. Returns { ok: true, data } or { ok: false, error }.
export function validate(input) {
  if (!input || typeof input !== 'object') return { ok: false, error: 'invalid' };
  if (input.website) return { ok: false, error: 'spam' }; // honeypot field, hidden from people
  if (!Object.prototype.hasOwnProperty.call(SUBJECTS, input.need)) return { ok: false, error: 'invalid' };
  const email = String(input.email || '').trim();
  if (!isEmail(email)) return { ok: false, error: 'email' };
  const body = cleanText(input.body, LIMITS.body);
  if (!body) return { ok: false, error: 'invalid' };
  const name = cleanText(input.name, LIMITS.name).replace(/\n/g, ' ');
  return { ok: true, data: { need: input.need, email, name, body } };
}

// RFC 2047 encoded header value, for the accented subject.
function encodeHeader(text) {
  return '=?UTF-8?B?' + base64(text) + '?=';
}

function base64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

// Builds the raw MIME message. Every header value is either fixed, validated or encoded,
// so nothing from the request can add a header.
export function buildMime(data, { from, to, now = new Date(), id = crypto.randomUUID() }) {
  const lines = [
    data.name ? 'Nom : ' + data.name : null,
    'E-mail : ' + data.email,
    '',
    data.body,
    '',
    '(Envoyé depuis le questionnaire de gabin-simond.fr)'
  ].filter((line) => line !== null).join('\n');
  const encoded = base64(lines.replace(/\n/g, '\r\n')).replace(/.{1,76}/g, '$&\r\n');
  const domain = from.split('@')[1];
  return [
    'From: ' + encodeHeader('Site gabin-simond.fr') + ' <' + from + '>',
    'To: <' + to + '>',
    'Reply-To: <' + data.email + '>',
    'Subject: ' + encodeHeader('Demande – ' + SUBJECTS[data.need]),
    'Date: ' + now.toUTCString(),
    'Message-ID: <' + id + '@' + domain + '>',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    encoded
  ].join('\r\n');
}

// One key per IPv4 address, and per /64 for IPv6, where a visitor can change the last 64 bits at will.
export function limiterKey(ip) {
  if (!ip) return 'unknown';
  if (!ip.includes(':')) return ip;
  const full = ip.includes('::')
    ? ip.replace('::', ':' + '0:'.repeat(8 - ip.split(':').filter(Boolean).length)).replace(/^:|:$/g, '')
    : ip;
  return full.split(':').slice(0, 4).join(':') + '::/64';
}

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
}

// env: { FROM_ADDRESS, TO_ADDRESS, ALLOWED_ORIGIN, SEND_EMAIL, LIMITER? }
// makeMessage(from, to, raw) wraps the raw MIME in Cloudflare's EmailMessage (injected for tests).
export async function handle(request, env, makeMessage) {
  if (request.method !== 'POST') return json(405, { ok: false, error: 'method' });
  if (request.headers.get('origin') !== env.ALLOWED_ORIGIN) return json(403, { ok: false, error: 'origin' });
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) {
    return json(415, { ok: false, error: 'type' });
  }
  // Fail closed: without the rate limiter binding, nothing is sent.
  if (!env.LIMITER) return json(503, { ok: false, error: 'config' });
  const { success } = await env.LIMITER.limit({ key: limiterKey(request.headers.get('cf-connecting-ip')) });
  if (!success) return json(429, { ok: false, error: 'rate' });
  if (Number(request.headers.get('content-length') || 0) > 16000) return json(413, { ok: false, error: 'size' });
  const raw = await request.text();
  if (raw.length > 16000) return json(413, { ok: false, error: 'size' });
  let input;
  try { input = JSON.parse(raw); } catch { return json(400, { ok: false, error: 'invalid' }); }
  const checked = validate(input);
  // A filled honeypot gets the same answer as a success, so bots learn nothing.
  if (!checked.ok) return checked.error === 'spam' ? json(200, { ok: true }) : json(400, { ok: false, error: checked.error });
  const mime = buildMime(checked.data, { from: env.FROM_ADDRESS, to: env.TO_ADDRESS });
  try {
    await env.SEND_EMAIL.send(makeMessage(env.FROM_ADDRESS, env.TO_ADDRESS, mime));
  } catch (err) {
    // Only Cloudflare's error message, never the request data (tested).
    console.error('send failed:', err && err.message);
    return json(502, { ok: false, error: 'send' });
  }
  return json(200, { ok: true });
}
