# Les séquences animées

Une séquence animée montre ce que les images ne montrent pas bien : une accroche qui claque, un chiffre qui monte, un schéma, un avant/après, une fin. C'est une page `pub-video` en 16:9, coupée en parties aux frontières des répliques qu'elle illustre. La voix et la musique de la vidéo passent par-dessus.

Lis d'abord [`shared/attention.md`](../../../shared/attention.md), sections 2 à 4 et 6 : une idée par plan, un seul grand mouvement, rien de gratuit. Ces règles décident de l'image ; celles d'ici disent comment la fabriquer.

## 1. Combien et lesquelles

- **3 à 6 pour 10 minutes de refonte** : l'accroche, les 2 ou 3 idées clés, la fin. **10 à 14 pour une vidéo nouvelle**, qui racontent l'histoire de bout en bout (voir [`images.md`](images.md)).
- **L'accroche passe la première** : `refonte-youtube apercu --extrait` en sort l'extrait à valider. Les autres séquences reprennent son décor, ses personnages et sa manière de bouger.
- Dans `script.md`, chaque réplique illustrée reçoit sa partie : `[motion <nom>-1]`, `[motion <nom>-2]`…, dans l'ordre. Une séquence d'une seule réplique s'écrit `[motion <nom>-1]`. Les parties qui se suivent dans le script s'enchaînent ; une image entre deux parties fait une coupe franche.
- Chaque partie dure le temps de sa réplique (voix et pause). Pour l'allonger, ajoute une pause à la réplique : `[motion fin-6 pause=3]`.

## 2. Fabriquer une séquence

Un seul projet `pub-video` pour toutes les séquences de la vidéo, une page par séquence. Les étapes 1 et 5 se lancent depuis le dossier du projet de la vidéo (celui de `refonte.json`), les étapes 2 à 4 depuis le projet motion. Tu lis ce fichier, `attention.md`, [`gestes.md`](../../pub-video/references/gestes.md) de `pub-video`, et, au besoin, la section du moteur qu'il te faut dans [`moteur.md`](../../pub-video/references/moteur.md) (son sommaire en tête). Les temps, les mots forts et les objets réutilisables viennent de la fiche ; les faits à afficher, l'atelier et les projets, du message qui t'a confié la séquence. Le `brief.md` de la vidéo et les pages des autres séquences restent fermés.

### 1. La fiche

```
refonte-youtube sequence <nom> fiche
```

Si `refonte.json` ne connaît pas encore le projet motion, la commande le demande : ajoute `--motion <projet motion>` (chemin absolu, ou relatif au dossier courant), gardé ensuite pour les autres séquences et pour `finir`. Un dossier nouveau convient : l'étape 2 le remplit.

Elle affiche, pour chaque partie :
- ses images et ses secondes, et ce qui vient avant et après (enchaînement ou coupe franche) ;
- chaque mot dit avec sa seconde ;
- les fenêtres des mots forts et la bande du cadre qu'ils couvrent.

Elle donne aussi le style de la vidéo et l'index des objets réutilisables du projet motion. Temps en secondes depuis le début de la séquence.

**Fini quand** la fiche s'affiche sans « VOIX ESTIMÉE » : une voix estimée se dit d'abord (`refonte-youtube voix`, puis `mots`).

### 2. Le squelette

Les personnages de la chaîne vivent dans `<atelier>/assets/motion/` (personnages, briques). Si `assets/personnages.js` manque dans le projet motion, copie les fichiers de ce dossier dans `assets/`. Si le dossier de l'atelier manque aussi, dessine le personnage dont la séquence a besoin (section 3) et crée-le. Puis, depuis le projet motion (la commande le crée s'il est vide, sinon elle ajoute seulement la page) :

```
pub-video new . --fiche fiches/<nom>.json
```

**Fini quand** `videos/<nom>.html` existe :
- sa durée en mesures ;
- la fiche embarquée ;
- une scène par suite de parties enchaînées, chaque partie commentée avec sa phrase ;
- le sol ;
- les imports des gestes, des personnages et des objets.

### 3. Les scènes

Écris d'abord le storyboard dans le commentaire de tête de la page. Une ligne par partie : ce que le spectateur doit comprendre, le seul plan qui le montre, son mouvement principal, et comment il devient le plan suivant. Relis-le : un objet absent de la phrase dite se retire avant d'être dessiné. Puis remplis les scènes avec les gestes et les objets de [`gestes.md`](../../pub-video/references/gestes.md), chaque geste calé sur un mot par `mot('…')`. Un bruitage se pose au temps de son geste, en secondes de la séquence : `cue(mot('outils'), 'pop', { v: 0.6 })` (la liste des sons : `pub-video sfx list`). Les plans s'enchaînent sur une seule bande : `film`, `trajet` et `camera` (« Une seule prise » dans `gestes.md`). Un objet sur mesure s'écrit en GSAP libre dans la page. S'il servira à une autre séquence, il va dans `assets/objets.js`, un export par objet, avec un commentaire d'une ligne au-dessus. Un personnage nouveau s'écrit dans `<atelier>/assets/motion/personnages.js`, puis ce fichier se recopie dans `assets/` du projet motion.

Les règles d'une séquence de refonte :
- **Ni voix ni musique** : `music: null`. Chaque partie a au moins un bruitage, et aucun ne tombe dans les 0,4 s avant une coupe franche.
- **Un texte à la fois** : pendant la fenêtre d'un mot fort, aucun texte de la page ne se lit, et rien n'entre dans sa bande, de 0,2 s avant à 0,2 s après la fenêtre. Compte comme dedans tout ce qui dessine (forme SVG, image, texte, boîte avec un fond ou une bordure) ; un élément `data-deco` et le halo du moteur n'y comptent pas.
- La marge de 0,2 s vaut pour la bande. Un texte ailleurs dans l'image peut entrer dès la fin de la fenêtre.
- **Le texte à l'écran ne répète pas la voix** : il en garde le cœur, en 6 mots au plus, et arrive avec le mot qu'il reprend.
- **Ce qui s'affiche est vrai** : seulement les faits que donne ton brief.
- **Les couleurs sont celles de la palette** : `theme.css` les reçoit de la fiche à la création du squelette, et [`shared/palettes.md`](../../../shared/palettes.md) dit où placer chacune.
- **L'image vit par son sujet** : jamais figée 1,5 s, une partie qui s'arrête comprise. Un geste du personnage ou une lente avancée de caméra suffit ; rien ne s'ajoute pour remplir. Un clin d'œil seul ne suffit pas : `finir` compare les pixels du rendu et le compte comme figé, même quand `check` l'accepte.
- **Un décor qui bouge compte** : `data-deco` sort un fond des contrôles de texte, pas du contrôle `charge`.

**Fini quand** chaque partie a son geste et son bruitage, et que le storyboard est dans la page.

### 4. Contrôler avant le rendu

```
pub-video check <nom>
pub-video check <nom> --json            # la seconde de chaque constat
pub-video sheet <nom> --times 9.6,12.4  # les images de ces secondes seulement
```

`check` lit la fiche du projet (`fiches/<nom>.json`) et applique les règles ci-dessus. Il mesure aussi la clarté : `charge` (trois choses ou plus qui bougent ensemble : 12 % du temps au plus, erreur à 18 %) et `fluide` (à-coups : erreur au-delà de 30 par minute, vise zéro). `data-deco` ne les fait pas taire. Corrige jusqu'à zéro erreur, en regardant seulement les secondes signalées. Puis une planche de la séquence (`pub-video sheet <nom> --every 0.5` ; `--out <fichier>` garde la précédente) pour ce que la machine ne juge pas : la relecture de spectateur d'`attention.md` (section 6), un geste qui contredit la phrase, un chiffre allumé trop tôt. Regarde aussi chaque changement de plan image par image (`--every 0.1`).

**Fini quand** `check` sort sans erreur, chaque avertissement gardé a sa raison, et une passe entière de relecture de spectateur ne trouve plus rien à enlever.

### 5. Finir

```
refonte-youtube sequence <nom> finir --fond
refonte-youtube sequence statut
```

`finir --fond` met la séquence dans la file de rendus et rend la main tout de suite. Un rendu après l'autre, la file :
- rend la page et la coupe à l'image près aux frontières de la fiche ;
- copie les parties dans `motion/` ;
- mesure chaque partie : nombre d'images, partie muette, crête, son coupé, image figée ;
- relance `plan` sur la séquence et écrit sa ligne dans « Séquences animées » de `brief.md`.

`statut` donne une ligne par séquence : « OK … », ou ses lignes « DÉFAUT … » avec la seconde et la partie. Sans `--fond`, `finir` fait le même travail et attend la fin.

**Fini quand** `statut` montre sa ligne « OK ». Attends le rendu et corrige chaque « DÉFAUT » (étapes 3 à 5). Ton rapport donne ces points seulement :
- la sortie de `finir` ;
- une ligne par partie sur ce qu'elle montre ;
- le résultat de `pub-video check` (étape 4) ;
- les objets et personnages ajoutés.

## 3. Personnages et objets

**Le style : plat et géométrique.** Une tête ronde, un corps en rectangle arrondi ou en goutte, des membres en traits épais à bouts ronds, deux points pour les yeux. Deux ou trois couleurs de la vidéo (celles de `theme.css`, jamais écrites en dur), sans ombre ni détail. Un personnage réaliste ou une bouche qui parle dépassent le moteur.

**Un personnage se dessine une fois**, dans `<atelier>/assets/motion/personnages.js` :
- son SVG en texte exporté ;
- ses mesures (`w`, `h`, `pieds`) ;
- une fonction qui rend ses membres, chacun un groupe nommé qui pivote à son articulation.

`placer()` le pose par ses pieds. Il garde la même tête d'une vidéo à l'autre.

**Les objets** : ceux de `gestes.js` (bulle, coche, flèche, sol, halo), les pictogrammes de `K.icon`, les maquettes `K.phone`, `K.browser`, `K.terminal`, et ceux de `assets/objets.js`.

## 4. Version 9:16 d'une séquence (Shorts)

Les Shorts que `video-verticale` tire de la vidéo publiée refont ses séquences en vertical au lieu de les recadrer. La version 9:16 de `<nom>` s'appelle `<nom>-9x16`. Elle garde les parties, les temps et les mots de la séquence. Elle diffère sur trois points :

- elle n'a aucun mot fort, parce que les sous-titres de `video-verticale` portent la voix ;
- sa page fait 1080 × 1920 ;
- ses parties vont dans `motion/<nom>-9x16-<n>.mp4`.

La vidéo publiée reste intacte : ces commandes n'écrivent ni dans `refonte.json` ni dans `brief.md`, et le projet motion est le dossier voisin en `-motion` quand `refonte.json` ne le nomme pas. Les étapes de la section 2 s'appliquent avec ce nom :

1. `refonte-youtube sequence <nom>-9x16 fiche`.
2. `pub-video new . --fiche fiches/<nom>-9x16.json` depuis le projet motion.
3. Les scènes. Relis le storyboard et les objets de `videos/<nom>.html`, puis recompose chaque partie pour un écran vertical : une idée par écran, empilée de haut en bas, et le texte en gros. Les règles de la section 2 restent, sauf celle des mots forts. Celle-ci est remplacée par une bande à laisser libre de tout texte et de tout objet, y 1180 à 1440 : c'est là que passent les sous-titres. Reste aussi dans la zone sûre des plateformes, que le moteur donne en `--safe-*`.
4. `pub-video check <nom>-9x16`, puis sa planche.
5. `refonte-youtube sequence <nom>-9x16 finir --fond`, puis `statut`.

**Fini quand** `statut` montre « OK <nom>-9x16 », et que la ligne est recopiée dans « Séquences 9:16 » du `brief.md` des extraits.

## 5. Critère de fin

Chaque `[motion …]` du script a son fichier dans `motion/`, `refonte-youtube sequence statut` ne montre que des lignes OK, `plan` ne signale plus de séquence introuvable ni plus courte que sa réplique, et chaque séquence a sa ligne dans « Séquences animées » de `brief.md`.
