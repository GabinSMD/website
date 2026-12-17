# Skills de design (tiers)

Deux skills Claude tiers, copiés pour que les sessions sur ce dépôt puissent les utiliser. Ils servent à relire et améliorer le design du site. Ils ne sont pas utilisés par le site lui-même.

| Skill | Source | Version copiée | Licence |
|---|---|---|---|
| `impeccable` | github.com/pbakaus/impeccable, dossier `.claude/skills/impeccable` | commit `637e3ad` (15/12/2026), skill v4.13.16 | Apache 2.0 (`impeccable/LICENSE`) |
| `ui-ux-pro-max` | github.com/nextlevelbuilder/ui-ux-pro-max-skill, dossier `.claude/skills/ui-ux-pro-max` | commit `0bf0771` (16/12/2026) | MIT (`ui-ux-pro-max/LICENSE`) |

## Ce qui a été copié, et ce qui ne l'a pas été

- `impeccable` : seulement `SKILL.md` et `reference/` (des consignes en Markdown).
  - Le dossier `scripts/` n'a **pas** été copié. Son lanceur télécharge et exécute un binaire. Il sert aussi à installer des hooks Claude et à injecter des scripts dans les pages.
  - Sans lui, le skill suit son repli prévu (« Launcher unavailable ») : il lit directement les fiches et le code. Les commandes `live`, `generate`, `hooks`, `doctor`, `shot` et `font-fetch` ne fonctionnent donc pas.
- `ui-ux-pro-max` : `SKILL.md`, `references/`, `data/` (CSV et JSON) et `scripts/*.py`, sans les tests.
  - Les scripts n'utilisent que la bibliothèque standard de Python : aucun appel réseau, aucune commande système.
  - Ils n'écrivent des fichiers qu'avec `--persist` ou `--output-dir`.

## Garde-fous

- Ne pas ajouter le dossier `scripts/` d'`impeccable`, ni lancer `npx impeccable …`, sans décision explicite de Gabin.
- Ne pas activer les hooks d'`impeccable` : ils modifient les réglages de Claude.
- Ne pas utiliser la génération d'images d'`impeccable` : elle envoie du contenu du projet à un service tiers.
- Les recommandations de ces skills ne priment ni sur la charte du site (Inter, #0062FE, #0D1B3A) ni sur la CSP stricte.

Mise à jour : recopier les mêmes dossiers depuis les dépôts sources, relire le diff, puis mettre à jour les commits ci-dessus.
