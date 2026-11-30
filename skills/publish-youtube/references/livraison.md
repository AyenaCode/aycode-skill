# Livrer la vidéo

Extrais une image de départ pour la miniature, à la seconde la plus parlante : `ffmpeg -ss <t> -i exports/<nom>.mp4 -frames:v 1 exports/<nom>_miniature-base.png`. Mets le journal à jour (statut « livrée », chemin de la vidéo) et la section « Livraison » de `publish-youtube/<date>.md`. Puis réponds à l'utilisateur, dans sa langue, sans jargon :

1. La vidéo, ses sous-titres `.srt` et l'image de miniature, chemins complets.
2. Le sujet en une ligne, et ce que montrent les 30 premières secondes.
3. Trois titres au choix, de 60 caractères au plus, la promesse en premier.
4. Une description prête à coller :
   - deux phrases d'accroche dans le ton de `ligne.md` ;
   - les chapitres de `exports/<nom>_chapitres.txt` ;
   - les sources des faits ;
   - la phrase de fin.
5. Une idée de miniature : 2 à 4 mots en très gros sur l'image extraite.
6. La musique : titres, auteurs, licence.
7. Ce que lui seul peut juger : la voix à l'oreille, le niveau de la musique, la justesse du ton.
8. Sur YouTube Studio :
   - téléverser le `.srt` dans Sous-titres ;
   - déclarer la voix clonée comme contenu modifié ou synthétique.

Si un dossier `exports/` existe au-dessus des projets, copie la vidéo et ses fichiers dans `exports/<vidéo>/`, `<vidéo>` étant le nom du projet sans son suffixe (`-motion`, `-refonte`, `-youtube`…) : les fichiers d'une vidéo s'y retrouvent, quel que soit le skill qui les a faits.
