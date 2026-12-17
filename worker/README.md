# Worker de contact

Le questionnaire du site envoie la demande en JSON à `https://gabin-simond.fr/api/contact`.

Ce Worker Cloudflare fait trois choses :
- il vérifie la demande : origine, type, taille, adresse e-mail, champ piège et limite de 5 envois par minute et par adresse IP ;
- il la transmet par e-mail à `contact@gabin-simond.fr`, avec l'adresse du visiteur en « Répondre à » ;
- il ne stocke rien.

Tant qu'il n'est pas déployé, le site continue de marcher. L'envoi échoue, et le questionnaire propose alors de préparer l'e-mail dans la messagerie du visiteur ou de copier la demande.

## Fichiers

- `handler.js` : la logique (vérifications, construction de l'e-mail), testée par `node --test` (`tests/contact-worker.test.mjs`).
- `index.js` : le point d'entrée Cloudflare, qui relie `handler.js` à `cloudflare:email`.
- `wrangler.toml` : la configuration (route, adresses, liaison d'envoi d'e-mail, limite de débit).

## Déployer, une seule fois (à faire par Gabin)

1. **Email Routing.** Dans le tableau de bord Cloudflare, sur la zone `gabin-simond.fr`, activer Email Routing.
2. **Adresse de destination.** Vérifier l'adresse qui doit recevoir les demandes.
   - La liaison `send_email` n'écrit qu'à une **adresse de destination vérifiée**.
   - Si `contact@gabin-simond.fr` est elle-même une adresse de routage qui renvoie vers une autre boîte, mettre cette boîte vérifiée dans `destination_address` et dans `TO_ADDRESS`. On peut le faire en variable secrète plutôt que dans le fichier public : voir ci-dessous.
3. **Expéditeur.** L'adresse `FROM_ADDRESS` (`formulaire@gabin-simond.fr`) doit appartenir à la zone. Aucune boîte n'est nécessaire.
4. **Déploiement.** Depuis ce dossier :
   ```bash
   npx wrangler login
   npx wrangler deploy
   ```
   La route `gabin-simond.fr/api/contact` est créée sur la zone. Le site doit passer par Cloudflare (nuage orange), ce qui est déjà le cas.
5. **Vérification.** Envoyer une demande depuis le site et vérifier la réception.

### Garder l'adresse de destination hors du dépôt (facultatif)

Retirer `TO_ADDRESS` de `[vars]`, puis lancer `npx wrangler secret put TO_ADDRESS`.

`destination_address` doit en revanche rester dans `wrangler.toml`. On peut aussi la retirer : la liaison accepte alors n'importe quelle adresse de destination vérifiée du compte.

## Ce qui est refusé

| Cas | Réponse |
|---|---|
| Autre méthode que POST | 405 |
| Origine différente de `https://gabin-simond.fr` | 403 |
| Corps qui n'est pas du JSON | 415 ou 400 |
| Plus de 16 000 caractères | 413 |
| Besoin inconnu, texte vide, adresse invalide | 400 |
| Plus de 5 envois par minute | 429 |
| Envoi impossible côté Cloudflare | 502 |

Si le champ piège est rempli, le Worker répond comme un succès mais n'envoie rien.
