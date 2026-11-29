# Module 7 : fusion radar + optique, et ses données

## Le problème

La fusion a besoin de **paires** : pour une même rencontre, des données radar (CDM) et des images. Aucun jeu public ne les fournit ensemble. Kelvins n'a que des CDM ; SPEED+, SPARK et NCSTP n'ont que des images. La seule source possible est notre propre simulation.

## Le choix : jumeler par objet, pas par instant

Il est impossible de photographier le débris au moment de la rencontre. Avant le TCA, les deux objets sont à des milliers de kilomètres l'un de l'autre, et à 11,8 km/s ils se croisent en une fraction de seconde.

Les images servent donc à **caractériser l'objet secondaire** : son type, sa taille et sa rotation. Elles sont prises à un autre moment, à distance connue, comme lors d'une mission d'inspection. La fusion est justifiée physiquement :

| Source | Ce qu'elle sait | Ce qu'elle ignore |
| --- | --- | --- |
| Radar (CDM, modules 1 et 5) | distance de passage, covariance, vitesse relative | la taille du débris : la Pc des CDM utilise un rayon par défaut de 10 m |
| Optique (modules 2, 4 et 6) | type et taille de l'objet, à distance connue | la géométrie de la rencontre |
| Vérité | Pc calculée avec le vrai rayon combiné (satellite protégé + objet) | |

La Pc varie comme le carré du rayon combiné. Le radar seul ne peut pas trouver la bonne réponse : l'écart entre « radar seul » et « fusion » mesure ce que l'optique apporte.

## Les données

1. **Bibliothèque d'objets** (module 2, rendue sur Colab) : 3 classes (satellite, fragment, étage de fusée) × 240 objets × 3 vues, plus 60 images vides. Chaque objet a une taille connue ; toutes ses vues sont dans la même partition. Scripts : `../m2_images_blender/ASAMAAN_bibliotheque_objets.py` et `../m2_images_blender/colab_bibliotheque.ipynb`.
2. **Paires** (`construire_paires.py`, sur le PC) : chaque rencontre du module 1 reçoit un objet de la bibliothèque, tiré selon les proportions du catalogue LEO (60 % de fragments, 25 % de satellites, 15 % d'étages). L'objet est choisi dans la même partition que la rencontre : aucun objet de test n'est vu à l'entraînement.
   - Branche radar : les 7 CDM, avec leur Pc recalculée pour un rayon par défaut de 10 m.
   - Branche optique : les 3 vues de l'objet.
   - Vérité : Pc du dernier CDM avec le vrai rayon combiné (2 m pour le satellite protégé, plus la demi-taille de l'objet). Risque élevé si elle dépasse 10⁻⁴.

La formule de Pc reproduit celle du module 1 à 4 chiffres près (cas de test de sa cellule 8).

**Essai sur une bibliothèque fictive :**
- 158 rencontres à risque élevé sur 10 000 ;
- la proportion dépend fortement du type d'objet : 0,2 % pour les fragments, 7,9 % pour les étages ;
- le radar seul se trompe sur 23 % des rencontres.

Les positifs étant rares, la fusion apprendra plutôt à **prédire log10 de la Pc vraie** (une cible continue, pour chaque rencontre), puis on évaluera la décision au seuil 10⁻⁴.

## Ce que cela coûte sur Colab

| Étape | Où | Unités |
| --- | --- | --- |
| Rendu de la bibliothèque (2 220 images) | Colab, T4 | environ 2 |
| Ré-entraînement du module 4 sur 3 classes | Colab, T4 | environ 2 |
| Module 6 : ResNet-50 sur la bibliothèque, puis export des caractéristiques | Colab, T4 | environ 2 à 4 |
| Paires, fusion (M7), tête de Pc (M8) | PC, processeur | 0 |

Total : environ 6 à 8 unités sur les 150. Les images restent sur Drive. Le dépôt ne reçoit que `metadata.csv` et les caractéristiques calculées par le module 6.

## Étapes

1. Ouvrir `modules/m2_images_blender/colab_bibliotheque.ipynb` dans Colab (GPU T4), faire l'essai, puis lancer le rendu. Le notebook télécharge le module 2 depuis GitHub si le dépôt est public ; sinon, copier d'abord `modules/m2_images_blender` dans `MyDrive/ASAMAAN/`.
2. Télécharger `metadata.csv` dans `modules/m7_fusion/bibliotheque/`.
3. Construire les paires :
   ```powershell
   modules\m5_lstm_cdm\.venv\Scripts\python.exe modules\m7_fusion\construire_paires.py --bibliotheque modules\m7_fusion\bibliotheque
   ```
4. Modules 4 et 6 sur Colab, puis fusion sur le PC.
