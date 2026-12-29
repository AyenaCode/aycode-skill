# Rassembler les images d'une vidéo nouvelle

Sans ancienne vidéo, rien n'est filmé. L'histoire est portée par les séquences animées : un personnage, son écran dessiné, ce qui lui arrive. Les clips de l'utilisateur et quelques captures s'y ajoutent quand voir la vraie chose aide à la refaire. Les règles d'image sont dans [`shared/attention.md`](../../../shared/attention.md), section 2.

## 1. Les faits d'abord

Chaque fait dit ou affiché a sa source primaire : annonce officielle, documentation, page produit, étude. Il entre dans « Faits vérifiés » de `brief.md` avec l'adresse et la date, puis dans la description de la vidéo. Le spectateur n'a pas à voir la page : la preuve reste en coulisses.

## 2. Les captures

Une capture montre un écran que le spectateur aura devant lui : un réglage à trouver, un résultat, un avant/après. Une page de documentation, un communiqué ou un article se racontent.

Depuis le dossier du projet, en lecture seule (la commande ouvre et fait défiler les pages, rien de plus) :

```
pub-video capture <url> [<url>…] --device desktop --out images/captures
```

Pour chaque page, elle écrit `images/captures/<nom>.png` (un écran) et `<nom>_full.png` (la page entière).

- **Montrer le détail** : `[image images/captures/<nom>.png zoom=1.5@0.3,0.4]` zoome vers le passage qui compte (fractions de la largeur et de la hauteur). Regarde la capture avant de choisir le point.
- **Parcourir une page** : `[image images/captures/<nom>_full.png defile]` la fait défiler de haut en bas. Une page de plus de 8 000 px de haut se recadre d'abord sur la partie utile : `ffmpeg -i <nom>_full.png -vf crop=iw:5000:0:0 images/captures/<nom>_haut.png`.
- **Un tiers se montre seulement par la page publique citée comme source.** Pas de capture d'un réseau social qui montre des personnes privées. Les données personnelles visibles se recadrent hors du champ.

## 3. Les clips de l'utilisateur

Les vidéos que l'utilisateur fournit (captures d'écran filmées, démonstrations, plans de coupe dont il a les droits) vont dans `clips/`. Regarde-les avec `refonte-youtube planche --fichier clips/<nom>.mp4 --pas 1`, puis utilise-les comme une ancienne vidéo : `[video clips/<nom>.mp4 0:10-0:25 zoom]`, `[=]` pour la suite. Une vidéo d'un tiers n'entre jamais, même courte.

## 4. Les séquences animées

Elles portent l'histoire : l'accroche, chaque scénario, la fin. Pour une vidéo nouvelle, compte 10 à 14 séquences de 20 à 60 secondes sur 10 minutes, avec le même personnage et le même décor du début à la fin. Lis [`motion.md`](motion.md), y compris sa section sur les personnages et les objets.

## 5. Le dosage

Sur 10 minutes, environ :

| Images | Part du temps |
|---|---|
| séquences animées | les trois quarts au moins, et toute la vidéo si l'histoire se passe sur un écran dessiné |
| captures et clips | le reste, là où le vrai écran aide à refaire le geste |
| cartons | un par minute au plus, pour une rupture |

Deux captures ne se suivent pas : entre elles, on revient au personnage.

## Critère de fin

Chaque fait a sa source dans « Faits vérifiés ». Chaque capture et chaque clip prévus sont dans le projet et ont été regardés. La section « Images » de `brief.md` liste ce que montre chacun.
