# On regarde quoi

Appli web en français qui propose un film à regarder.
En ligne : https://sattaley.github.io/films/ (GitHub Pages, branche `main`, racine du dépôt).

## Comment m'aider

Je veux apprendre à corriger et améliorer l'appli moi-même.

- Réponds en français, avec des mots simples.
- Explique d'abord où regarder et pourquoi, puis laisse-moi essayer. Ne corrige à ma place que si je le demande.
- Relis ce que j'écris et dis-moi franchement ce qui ne va pas.
- Quand tu modifies toi-même, fais de petits changements et montre les lignes modifiées.
- Demande avant de pousser sur `main` : le site public change quelques minutes après.

Exercices prévus, du plus simple au plus dur :

1. changer la couleur d'un genre (`COULEUR` dans `index.html`)
2. corriger un résumé dans `films.json`
3. changer la taille d'un texte ou d'un bouton (CSS)
4. régler la distance du swipe
5. proposer plus souvent un film récent (`tire()` et `recent()` dans `index.html`)
6. écrire un bouton « Partager un film »

## Règles importantes

- Le dépôt est public. Ne jamais écrire la clé TMDB, un mot de passe ou une information personnelle dans un fichier, un commit ou une conversation. La clé est dans le secret GitHub `TMDB_KEY`.
- Garder la mention de TMDB et de JustWatch dans l'appli : c'est une condition d'utilisation. L'usage doit rester non commercial (ni pub, ni paiement).
- L'adresse de la base Firebase (`BASE` dans `index.html`) est publique, c'est normal : ce sont les règles de `firebase-regles.json` qui protègent la base. Si on change ce fichier, il faut aussi recopier les règles dans la console Firebase (Realtime Database, onglet Règles). Ne jamais mettre de clé privée ou de compte de service dans le dépôt. Rester sur l'offre gratuite Spark.
- Compteur de visites : `visite()` dans `index.html`, statistiques sur https://onregardequoila.goatcounter.com. Ne pas le remplacer par le script standard `count.js`, qui enverrait le code des parties. Garder la phrase dans « À propos ».
- Ne pas modifier à la main `images.json`, `plateformes.json` et `auto.json` : le script de nuit les réécrit.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Toute l'appli : page, styles et JavaScript, sans framework ni compilation |
| `films.json` | Films choisis à la main (à modifier ici) |
| `auto.json` | Films ajoutés automatiquement, pour arriver à 3 400 au total |
| `images.json` | Affiches et bandes-annonces des films choisis à la main |
| `plateformes.json` | Plateformes où voir ces films |
| `scripts/images.mjs` | Récupère tout cela chez TMDB (`CIBLE` = nombre total de films, `RECENTS` = places gardées pour les films récents) |
| `firebase-regles.json` | Règles de sécurité de la base du jeu en ligne |
| `qrcode.js` | Dessine le QR code du jeu (bibliothèque qrcode-generator, licence MIT, à ne pas modifier) |
| `.github/workflows/images.yml` | Lance ce script chaque nuit, et à chaque changement de `films.json` ou du script |

Un film dans `films.json` :

- `t` titre, `y` année, `d` durée en minutes, `r` réalisation, `p` résumé
- `g` genres : `sf` science-fiction, `dr` drame, `th` thriller, `ac` action, `co` comédie, `an` animation, `ho` horreur, `av` aventure
- `h` envies : `rire`, `emu`, `refl`, `evad`, `adre`, `fris`
- `i` thème du dessin affiché quand il n'y a pas d'image
- `id` numéro TMDB, facultatif : à ajouter si le script trouve le mauvais film

## Se repérer dans `index.html`

- `charge()` et `suite()` : chargement des films
- `pool()`, `tire()`, `next()` : filtres et choix du film proposé
- `epoque()`, `vintage()`, `recent()` : tri par année de sortie
- `avance()`, `recule()` : film suivant et précédent
- `show()` : affichage du film
- `mark()` : ajout à « Ma liste » (à voir ou déjà vu)
- `lists()`, `cat()` : écrans « Ma liste » et catalogue
- `aller()` : changement d'écran
- `say()` : petit message en bas
- `amorce()`, `couleurs()`, `arrive()` : transition du mode Vintage (réglages `DUREE` et `IMAGE`)
- `jeu()`, `vote()`, `classement()`, `revele()` : jeu à plusieurs (l'état de la partie est dans `J`, les couleurs des joueurs dans `TON`)
- `cree()`, `rejoint()`, `ecoute()`, `majN()`, `quitte()` : jeu en ligne, chacun sur son téléphone (l'état est dans `N`)
- `COULEUR`, `mesGenres()`, `ambiance()`, `eclaire()` : lumières

Les listes de chaque personne restent dans son navigateur (`localStorage`). Ne pas renommer `films-listes` ni changer la façon de fabriquer la clé d'un film (`key()`), sinon elles sont perdues.

## Choix déjà faits, à garder

- Le swipe sert seulement à passer au film suivant ou à revenir au précédent. Il ne classe pas le film.
- Les filtres restent bien visibles.
- Le petit message s'affiche en bas, disparaît tout seul et ne cache jamais l'image.
- Dans « Ma liste », on voit 4 films puis « Voir tout ».
- La barre du bas reste visible pendant le swipe (`overflow-x: clip` sur `html` et `main`).
- Chaque genre a une couleur fixe. « Ma liste » prend la lumière du genre dominant, le catalogue garde la lumière citron.
- Le bouton « Vintage » propose seulement les films d'avant 2000 et change l'ambiance de l'écran Film (couleurs dans `:root.vintage`). Éteint, les films proposés datent de 2015 ou après (`DEFAUT`), sauf si on choisit « Depuis 2000 » dans les filtres. « Ma liste » et le catalogue gardent leurs couleurs. La transition s'ouvre en cercle depuis le bouton, avec une lueur discrète, puis un compte à rebours 3, 2, 1 sur l'image.
- Le jeu se joue à plusieurs, sur un seul téléphone (2 à 6 personnes) ou chacun sur le sien avec un code ou un QR code (2 à 8 personnes), sans compte. Les votes restent secrets jusqu'à la fin. Le film avec le plus de « oui » gagne, puis les coups de cœur, puis le hasard. On vote avec les boutons, pas en glissant.
- Les boutons ne bougent pas d'un film à l'autre.
- Respecter le réglage « réduire les animations » du téléphone.

## Tester et publier

```
git pull --ff-only
python3 -m http.server 8000
```

Le `git pull` d'abord, car le robot enregistre des fichiers la nuit. Ouvrir ensuite http://localhost:8000 (ouvrir `index.html` directement ne marche pas, les films ne se chargent pas).

Vérifier sur une largeur de téléphone, environ 360 px : swipe, filtres, « Ma liste », bouton Retour. Après un push, la mise à jour en ligne peut prendre une dizaine de minutes.
