# Branche extraits : des Shorts tirés d'une vidéo YouTube publiée

But : 3 à 5 Shorts de 30 à 60 s. Chacun est un moment de la vidéo qui se comprend seul et dont la première phrase accroche dès la première seconde. On ne prend des extraits que des vidéos de l'utilisateur.

Deux cas, que `short new` décide :

- **Projet retrouvé** : la vidéo a été fabriquée sur ce PC par `refonte-youtube`, pour la vidéo du jour de `publish-youtube` ou pour une refonte. On repart de ses fichiers. Lis aussi la section « Projet retrouvé » en fin de fichier.
- **Vidéo introuvable** : `montage-youtube` la transcrit, chaque moment se coupe entre deux mots, puis se recadre.

Les dossiers vont dans `projets/`, sinon dans le dossier courant :

- `<sujet>-extraits/` : `extraits.json`, `brief.md`, `coupes/<n>.mp4` et leurs planches. Pour une vidéo introuvable, il contient aussi `montage/`.
- `<sujet>-extrait-<n>-vertical/` : l'habillage du Short n, un projet `video-verticale` comme les autres.

Le `brief.md` des extraits est la mémoire de la branche. Coche son « Avancement » à chaque étape finie. Tiens à jour la colonne « État » de chaque moment : choisi, validé, coupé, habillé, livré.

**Reprise** : relis ce fichier, puis le `brief.md` des extraits. Reprends à sa première case non cochée, ou au premier moment qui n'est pas « livré », dans le `brief.md` de son habillage.

## E0. Outils

L'étape 0 du `SKILL.md`. Pour un lien, il faut `yt-dlp` : `doctor` le marque `--` quand il manque.

**Fini quand** chaque `doctor` lancé écrit « Tout le nécessaire est installé ».

## E1. Retrouver la vidéo

Depuis l'atelier : `video-verticale short new projets/<sujet>-extraits <fichier | lien>`. `<sujet>` est un mot-clé court, en minuscules, sans espace. La commande dit l'un de ces trois cas :

- **Projet retrouvé** : suis la section « Projet retrouvé ».
- **À CONFIRMER** : seule la durée correspond. Demande à l'utilisateur si la vidéo est bien celle du projet nommé. S'il répond non, efface le dossier des extraits et refais `short new` avec `--projet aucun`.
- **Introuvable** : lance les deux commandes que `new` affiche, `montage-youtube new` puis `montage-youtube analyse`. Elles prennent plusieurs minutes pour une vidéo de 10 min : lance-les en arrière-plan.
  - Seules ces deux commandes de `montage-youtube` servent. Elles écrivent `montage/montage.md`, la vidéo phrase par phrase avec ses temps (`P001`, `P002`…), et la planche `montage/work/rush-1_planche.png`.
  - Le mode « visage » ou « écran » qu'annonce `analyse` ne décide pas du cadrage : une vidéo en motion design y passe pour « visage ».

Remplis la section « Source » du `brief.md` :

- **Langue** : celle de la vidéo.
- **Voix clonée** :
  - oui quand le `refonte.json` du projet a un profil de voix ;
  - pour une vidéo introuvable, ce qu'en dit l'utilisateur, sinon « inconnu ».

**Fini quand** la section « Source » est remplie et que, pour une vidéo introuvable, `montage/montage.md` existe.

## E2. Choisir les moments

Lis toute la vidéo, phrase par phrase : `montage.md`, ou la liste du projet retrouvé. Un bon moment :

- **se comprend seul** : il n'a ni « comme on l'a vu », ni pronom ou image qui renvoie à ce qui précède ;
- **accroche dès la première seconde** : sa première phrase est une question, un chiffre, un résultat surprenant ou une promesse. Il peut commencer sur cette phrase au milieu d'un passage, si ce qui la précède n'est pas nécessaire pour comprendre ;
- **finit sur une conclusion**, de préférence suivie d'un ⏸ dans `montage.md`. La coupe tombe alors dans la pause et le son finit en fondu ;
- **dure de 30 à 60 s** ;
- **ne chevauche aucun autre moment**. Les limites de chapitre font de bons points de coupe.

Garde les 3 à 5 meilleurs. Note chacun dans « Moments » :

- son numéro ;
- son début et sa fin, en phrases (`P012 → P019`) et en temps ;
- sa durée ;
- sa première phrase ;
- la raison du choix.

**Fini quand** 3 à 5 moments sont notés, chacun avec sa raison.

## E3. Validation de la liste

Envoie la liste à l'utilisateur. Pour chaque moment : la première phrase telle qu'elle est dite, la durée, la raison. Ajoute ce qui se passe ensuite : la coupe, l'habillage et, pour un projet retrouvé, les séquences animées à refaire en 9:16. Attends sa réponse.

**Fini quand** l'utilisateur valide la liste, ou que ses corrections sont notées dans « Moments ».

## E4. Séquences animées en 9:16

Pour une vidéo introuvable, coche la case avec « sans objet ». Pour un projet retrouvé, voir la section « Projet retrouvé ».

## E5. Couper et cadrer

Pour chaque moment, depuis le dossier des extraits :

```
video-verticale short couper <n> --de P012 --a P019 [--cadre flou | 0.5]
```

La coupe va dans `coupes/<n>.mp4`, en 1080 × 1920, et sa planche dans `coupes/<n>-planche.png`, avec une image toutes les 2 s. Coupe d'abord avec `flou`, la valeur par défaut, puis ouvre la planche : l'image entière s'y voit au centre. Choisis ensuite le cadrage, un seul par moment :

- **Recadrer** quand tout ce qui compte tient dans une colonne de 32 % de la largeur, d'un bout à l'autre du moment. C'est le cas d'un visage, d'une personne seule, d'un téléphone ou d'une fenêtre étroite.
  - La colonne fait 607 px sur 1920 et remplit tout l'écran du téléphone.
  - Recoupe avec `--cadre` à la position de son centre : de 0 (à gauche) à 1 (à droite), 0,5 au centre.
  - Puis regarde de nouveau la planche.
- **Fond flou** dans tous les autres cas : un contenu d'écran sur toute la largeur, deux personnes, une diapositive, un texte que le recadrage couperait, ou une zone utile qui se déplace.
  - L'image garde 100 % de son cadre, à 56 % de sa taille.
  - Elle occupe une bande de 1080 × 608 au centre, de y 656 à 1264.

Note le cadrage choisi dans la colonne « Cadre ».

**Fini quand** chaque moment a sa coupe et que tu as regardé sa planche. `couper` dit la durée et les phrases du début et de la fin : chaque coupe tient entre 30 et 60 s et commence et finit sur les phrases choisies.

## E6. Habiller chaque Short

Pour chaque coupe, lance la ligne que `couper` affiche :

```
video-verticale new projets/<sujet>-extrait-<n>-vertical <coupe>
```

Puis fais les étapes 4 à 9 du `SKILL.md` dans ce dossier. L'étape 7 se fait une fois pour tous les Shorts : envoie tous les aperçus ensemble. La réponse de l'étape 9 est commune, voir E7. Dans la section « Demande » de chaque `brief.md`, écris :

- branche « extraits » ;
- la source : `coupes/<n>.mp4`, moment n° n ;
- la durée : celle de la coupe.

Ce qui change pour un extrait :

- **Musique** :
  - Pour une vidéo introuvable, laisse `musique` à `null`. Son son est gardé tel quel, parce qu'elle a souvent déjà sa propre musique. Si l'utilisateur dit qu'elle n'en a pas, ajoute une musique comme d'habitude.
  - Pour un projet retrouvé, voir sa section.
- **Sous-titres** : `hauteur` 0,7 sur fond flou, juste sous l'image. Garde 0,68 en recadrage.
- **Titre d'accroche** : il ne dit que ce que dit la vidéo, avec les mots du moment ou d'un autre passage. Tout chiffre du titre y est prononcé. Note chaque titre dans « Titres d'accroche » du `brief.md` des extraits, avec la phrase qui le dit et sa seconde dans la vidéo.
- **Zooms** : `new` n'en propose aucun, puisqu'une coupe n'a pas de saut. Un zoom sert seulement à souligner un mot fort.

**Fini quand** pour chaque Short, `video-verticale build` affiche OK, `check` ne signale aucune erreur, et tu as regardé la planche de l'export. La colonne « État » de chacun dit alors « habillé ».

## E7. Livrer

Une seule réponse à l'utilisateur, dans sa langue, sans jargon :

1. Pour chaque Short :
   - la vidéo et son fichier de publication, chemins complets ;
   - son titre, différent pour chaque Short ;
   - sa durée ;
   - ce que montrent ses 3 premières secondes ;
   - le moment d'origine dans la vidéo (début et fin).
2. La musique de chaque Short quand il y en a une : titre, auteur, licence.
3. Ce que lui seul peut juger : le son à l'oreille, l'orthographe des noms, la force de chaque accroche.
4. La publication :
   - un Short à la fois, pas tous le même jour ;
   - les sous-titres automatiques de la plateforme restent coupés ;
   - quand la voix est clonée : déclarer un contenu modifié ou synthétique sur YouTube, et mettre l'étiquette « IA » sur TikTok et Instagram.

Chaque étape 9 a déjà copié ses fichiers dans `exports/<sujet>-extrait-<n>/` quand ce dossier `exports/` existe.

**Fini quand** l'utilisateur a les chemins, le bilan et les réserves, et que chaque moment est « livré ».

## Projet retrouvé

La vidéo a son projet `refonte-youtube` (`projets/<date>-<sujet>-youtube` ou `projets/<sujet>-refonte`), et souvent son projet de séquences animées (`-motion`). Tu les lis sans rien y changer : `script.md`, `refonte.json`, `brief.md`, `voix/` et les exports restent tels quels. Les commandes ci-dessous y ajoutent seulement des fichiers dont le chemin contient `9x16` ou `vertical`. Le dossier de `refonte-youtube` est celui qu'affiche `video-verticale doctor`.

- **E2, la liste** : lance `refonte-youtube plan` depuis le projet. Il donne chaque réplique avec son numéro, son début, ce qui est à l'écran et son texte, ainsi que les chapitres.
  - Points de coupe : les fins de réplique et les chapitres.
  - Texte exact : `script.md`. Le `.srt` ne sert qu'au texte, parce que ses temps sont estimés.
  - Faits : « Faits vérifiés » du `brief.md` du projet. Ils confirment un chiffre ou un nom ; le titre d'accroche, lui, ne dit que ce que dit la vidéo.
  - Un moment va d'une réplique à une autre : note-le `r12 → r19`, avec les temps.
- **E4, les séquences en 9:16** : chaque séquence animée qu'un moment validé traverse est refaite en vertical. Ce sont les plans `motion <nom>-<k>` de la colonne « à l'écran » de `plan`. Confie chacune à un sous-agent, avec la section 4 de `references/motion.md` du skill `refonte-youtube`, le dossier du projet et celui du projet motion.
  - `finir --fond` met la séquence dans la file de rendus. Suis-la avec `refonte-youtube sequence statut`, lancé sans `--motion`.
  - Recopie sa ligne dans « Séquences 9:16 ».
  - Une séquence sans version 9:16 passe entière sur fond flou, et `couper` le signale. Garde-la ainsi seulement si l'utilisateur le préfère, et note-le.
- **E5, couper** : `video-verticale short couper <n> --de <réplique> --a <réplique>`.
  - `refonte-youtube vertical` refait le passage en 1080 × 1920 depuis les fichiers du projet : les séquences dans leur version 9:16, les autres images entières sur fond flou, les captures hautes en défilement, les cartons sur leur fond uni.
  - Il n'incruste aucun texte et ne met pas de musique. Le son est la voix, avec les bruitages des séquences.
  - La voix seule va dans `coupes/<n>_voix.wav`.
  - `--cadre` ne sert pas. Regarde la planche, puis écris « 9:16 » dans « Cadre », ou « 9:16 et flou » quand des plans passent sur fond flou.
  - Une capture d'écran très large devient, sur fond flou, une bande de texte trop petite pour se lire. Si la planche en montre une qui porte le propos, préfère un moment sans elle ou dis-le à l'utilisateur.
- **E6, habiller** : lance la ligne que `couper` affiche, `video-verticale new … --voix coupes/<n>_voix.wav`, pour que la transcription lise la voix seule.
  - La coupe n'a pas de musique : choisis-en une comme d'habitude (`habillage.md`, section « Musique »), de 12 à 20 LU sous la voix.
  - Les bruitages des séquences y sont déjà : ajoutes-en peu.
  - Sous-titres à 0,7 : ils passent sous l'image floue, dans la bande que les séquences 9:16 laissent libre.
  - L'orthographe des noms vient de `script.md` et de « Noms et termes » du `brief.md` du projet : reporte-la dans `corrections`.
- **E7, livrer** : la voix de ces projets est clonée. Le rappel de déclaration fait donc partie de la livraison.
