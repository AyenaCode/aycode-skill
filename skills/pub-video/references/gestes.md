# Gestes : la bibliothèque des pages écrites à la main

`/engine/gestes.js` et `/engine/gestes.css` : les gestes, les personnages et les objets qui reviennent d'une séquence à l'autre. Une page s'en sert pour ce qui se répète et écrit en GSAP libre (ou avec `K`) ce qui n'existe qu'une fois : un objet sur mesure, une mise en scène propre. Rien ne suppose un format : les mêmes appels marchent en 16:9 et en 9:16.

## Partir du squelette (séquence refonte-youtube)

```
pub-video new . --fiche fiches/<nom>.json
```

Écrit `videos/<nom>.html` à partir de la fiche :
- la durée du setup (`bars`) ;
- la fiche embarquée ;
- une scène par suite de parties enchaînées (une coupe franche est là où le décor peut changer) ;
- le sol, au-dessus de la bande des mots forts ;
- les imports de `gestes.js`, de `assets/personnages.js` et de `assets/objets.js` quand ils existent.

Chaque partie y est commentée avec sa phrase et ses mots forts. Tu remplis les scènes. La page vierge ne compte encore aucun bruitage et aucune image qui bouge : `pub-video check` les signale partie par partie. C'est la liste de ce qui reste à écrire.

## Temps

| Appel | Rend |
|---|---|
| `sequence()` | `{ fiche, P, mot, couleurs }`, lus dans la fiche embarquée |
| `P[i]` | le début de la partie i + 1, en secondes ; `P[n]` la fin de la dernière |
| `mot('mangue mur', n = 1)` | la seconde où la voix commence ces mots, la n-ième fois. Écris-les comme la fiche les affiche (sa transcription, fautes comprises). Un mot absent arrête la page avec un message |
| `couleurs` | `{ accent, texte, surAccent, fond }` du style de la vidéo |

Cale chaque geste sur un mot : `jaillit(bulle, mot('outils'))`. Un temps qui suit la voix bouge avec elle quand une réplique est redite.

## Gestes

`const { va, pose0, … } = animateur(s, P[i])` : `s` est la timeline de la scène, `P[i]` son début. Tous les temps sont en secondes absolues de la séquence. Chaque geste part de la dernière valeur écrite pour chaque propriété (un `fromTo` complet). L'image est donc la même quel que soit l'ordre de rendu des images.

| Geste | Fait |
|---|---|
| `va(cible, { x, scale… }, at, dur = 0.3, ease)` | va vers ces valeurs |
| `pose0(cible, { … })` | pose l'état de départ, sans animation |
| `vaut(cible, 'x')` | la dernière valeur écrite |
| `jaillit(cible, at, { de = 0.4, dur, ease })` | apparaît d'un coup et grossit en ressort |
| `part(cible, at, { y… }, dur = 0.22)` | sort, en fondu, avec un déplacement |
| `ecrase(cible, at, { de = 1.7, dur })` | tombe de grand à sa taille ; rend l'instant de l'impact |
| `bat(cible, at, { k = 1.12, dur })` | un battement d'échelle |
| `oscille(cible, { rotation: 12 }, at, { dur = 0.1, fois = 2 })` | aller-retour depuis la valeur connue : hochement, tremblement, pulsation |
| `tasse(cible, at, { k = 0.86, l = 1, origine: '50% 100%' })` | s'écrase à l'atterrissage puis revient en ressort |
| `secoue(cible, at, { amp = 10, dur = 0.3 })` | secousse qui s'éteint |
| `balance(cible, at, { amp = 6, n = 5 })` | balancement qui s'éteint |
| `vole(cible, repos, de, a, at, dur, haut = 140)` | vol en arc d'un centre à un autre |
| `trace(chemins, at, dur = 0.3)` | dessine des traits SVG de 0 à 100 % |

## Une seule prise

Pour enchaîner les plans sans coupe ni fondu. Tout se calcule depuis le temps `t`, en secondes absolues.

| Appel | Fait |
|---|---|
| `film(el, s, { haut })` | une bande de plans : `const f = film(el, s)`, `const a = f.plan(), b = f.plan()`, puis `f.glisse(a, b, mot('café'))` glisse de l'un à l'autre (`vers: 'gauche'` par défaut, `d` 0,8 s). Un plan hors du cadre n'est plus dessiné. `haut` laisse un sol ou la bande des mots forts immobile dessous |
| `trajet(x, y, [[at, dur, x, y, haut], …])` | un chemin en étapes douces ; `haut` le courbe en arc. Rend `t => [x, y]`, à poser dans `s.frame((_, t) => …)` |
| `camera(plan, [x, y, zoom], [[at, dur, x, y, zoom], …])` | un seul mouvement de caméra, déplacement et zoom liés. Rend la fonction à appeler dans `s.frame((_, t) => …)` |
| `douceur(t, at, dur, ease)` | la progression de 0 à 1 d'un geste, pour tout ce qui se dessine à la main |

- Le mur, la table et le sol se dessinent sous la bande, une fois : ils restent immobiles, seul le sujet voyage.
- Un objet garé hors du cadre d'un plan revient à l'image pendant le glissement : cache-le avec `autoAlpha`.
- Pour garder les pieds sur le sol pendant un zoom k, vise y = SOL − SOL / (2k) avec `{ centre: [W / 2, SOL / 2] }`.
- Un personnage présent dans deux plans qui se suivent va dans un calque au-dessus de la bande, sinon on en voit deux pendant le glissement.
- Deux gestes qui se touchent sur la même propriété donnent un à-coup, que `check` signale (`fluide`) : écris-les en un seul `trajet`.

## Personnages

`placer(parent, perso, [fx, fy], k, gauche = false)` pose un personnage par ses pieds au point (fx, fy), à l'échelle k, tourné à gauche ou non. Il se retourne autour de ses pieds, qui restent en place.

- `perso` est son dessin : `{ svg, w, h, pieds: [x, y], membres }`. Par exemple `{ ...COCO, svg: coco, membres: membresCoco }`.
- Rend `{ oiseau, dedans, c, k, fx, fy, pt }` : `oiseau` est la boîte à déplacer, `c` ses membres, `pt(vx, vy)` un point de son dessin en coordonnées de la page.

Les personnages de la chaîne (Coco, le dev, les briques) vivent dans `assets/personnages.js` du projet. La bibliothèque n'en connaît aucun.

## Objets

| Appel | Fait |
|---|---|
| `texte(parent, 'sticker', 'RETIENS', cx, y, style)` | un bloc de texte centré sur cx, son haut à y |
| `sol(parent, y)` | la ligne du sol (décor pour les contrôles) |
| `halo(parent, { x = 50, y = 44, taille = 1300 })` | une lueur douce de l'accent derrière la scène |
| `coche(64, { trait, fond })` | une coche en SVG, sur un disque si `fond` est donné |
| `bulle(parent, x, y, w, hh, pointes, { fill, stroke, dash })` | une bulle et ses pointes `[[base1, base2, pointe]]` ; rend `{ out, dans }`, les textes vont dans `out` |
| `fleche(parent, de, a, { courbe = 0.2, couleur, ep })` | une flèche courbe, invisible au départ : `trace([f.corps], t)` puis `trace([f.pointe], t + dur)` |

Classes de `gestes.css` : `.sticker` (étiquette « tampon » dans l'accent), `.gros` (gros texte), `.point-q` (grand « ? » dans l'accent). Une page règle leur taille dans son propre `<style>`.

## Les objets d'un projet

Un objet sur mesure dont une autre séquence aura besoin (une caisse à outils, une table de mixage) va dans `assets/objets.js` du projet motion :
- un export par objet ;
- un commentaire d'une ligne juste au-dessus, qui dit ce qu'il est.

L'index de la fiche liste ces exports avec leur commentaire, et le squelette les importe : aucune séquence n'a besoin de lire la page d'une autre. Ce qui ne sert qu'une fois reste dans sa page.
