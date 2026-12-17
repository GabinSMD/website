// Cloudflare Worker entry point for the contact questionnaire (route: gabin-simond.fr/api/contact).
import { EmailMessage } from 'cloudflare:email';
import { handle } from './handler.js';

export default {
  fetch(request, env) {
    return handle(request, env, (from, to, raw) => new EmailMessage(from, to, raw));
  }
};
