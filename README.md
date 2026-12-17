# website

Le site de Gabin Simond, [gabin-simond.fr](https://gabin-simond.fr).

Une page statique en HTML et CSS, sans étape de build. Deux petits scripts : `theme.js` gère le choix du thème clair ou sombre, `contact.js` le questionnaire de contact, qui envoie la demande au Worker Cloudflare du dossier `worker/` (voir `worker/README.md`), avec un repli vers la messagerie du visiteur. Les polices sont hébergées avec le site.

## Voir le site en local

```bash
python3 -m http.server 8000
```

Puis ouvrir <http://localhost:8000>.

## Tests

La logique du questionnaire et celle du Worker sont testées avec Node 22.7 ou plus récent, sans dépendance :

```bash
node --test
```
