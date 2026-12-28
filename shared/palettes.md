# La palette d'une vidéo

Chaque vidéo sans marque de produit a sa propre palette : un fond, un texte, une couleur forte et une seconde couleur. Deux vidéos qui se suivent ne se ressemblent jamais par leurs couleurs. La pub d'un produit garde les couleurs du produit.

## Choisir

```
pub-video palette --journal <publish/journal.md | publish-youtube/journal.md>
```

La commande lit la colonne « Palette » du journal et liste seulement les palettes permises : aucune des trois dernières, ni la famille (clair, vif, sombre) de la dernière. Prends celle qui va le mieux au ton du sujet ; la liste dit à quoi chacune convient. Sans journal, `pub-video palette` les liste toutes : écarte celle de la vidéo la plus récente du dossier `projets/` (`--palette` dans son `theme.css`, `palette` dans son `refonte.json` ; rien d'écrit veut dire `nuit`).

Une palette imposée par l'utilisateur ou par « Style » de `ligne.md` passe avant.

## Appliquer

`pub-video palette <nom>`, depuis le dossier du projet : elle écrit les couleurs dans `theme.css` ou dans le style de `refonte.json`.

**D'une vidéo précédente on reprend la police, la carte de fin, le personnage et le rythme, jamais le fond, les couleurs ni son `theme.css`.** Un ancien brief qui parle de « fond nuit » décrit cette vidéo-là, pas la série.

## Placer les couleurs

- **Le fond** (`--bg`) tient la plus grande partie de l'image. Pour que deux scènes voisines diffèrent, alterne avec `--surface` ou un aplat de `--brand` (texte en `--brand-ink`).
- **La couleur forte** (`--accent`) va à une seule chose par scène : le mot clé, le chiffre ou l'objet dont parle la voix, là où l'œil doit aller. Un texte posé dessus est en `--accent-ink`.
- **La seconde** (`--brand`) sert à opposer : l'autre camp d'une comparaison, le second personnage, l'avant face à l'après. Elle garde le même sens du début à la fin.
- **Tout passe par les variables** de `theme.css` : une couleur écrite en dur (`#fff`, `#0E0E10`) devient illisible sur une autre palette. Un objet blanc sur un fond clair reçoit un contour `--ink`.
- **Les sous-titres incrustés** des vidéos verticales restent blancs à contour noir, avec le mot dit en jaune : ils se lisent sur toutes les palettes.
