# website

Le site de Gabin Simond, [gabin-simond.fr](https://gabin-simond.fr).

Une page statique en HTML et CSS, sans étape de build. Quatre petits scripts : `theme.js` gère le choix du thème clair ou sombre, `motion.js` lance les schémas animés quand ils arrivent à l’écran, `tools.js` replie la liste des outils sur téléphone, `contact.js` le questionnaire de contact, qui envoie la demande au Worker Cloudflare du dossier `worker/` (voir `worker/README.md`), avec un repli vers la messagerie du visiteur. Les polices sont hébergées avec le site.

## Voir le site en local

```bash
python3 -m http.server 8000
```

Puis ouvrir <http://localhost:8000>.

## Modifier le style ou le questionnaire

Cloudflare garde `style.css` et `contact.js` en cache jusqu’à 4 heures. À chaque modification de l’un d’eux, changer le `?v=` de son adresse dans les pages HTML (numéro de la PR, par exemple), sinon la nouvelle page s’affiche avec l’ancien fichier. Même règle pour `motion.js`, `tools.js` et pour `images/icones.svg`, qui regroupe les pictogrammes (Lucide) et les logos des technologies (Simple Icons).

## Tests

La logique du questionnaire et celle du Worker sont testées avec Node 22.7 ou plus récent, sans dépendance :

```bash
node --test
```
