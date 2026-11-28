# Modules scientifiques d'ASAMAAN

Un dossier par module de la chaîne, nommé `m<numéro>_<rôle>_<outil>`. Les modules sans dossier ne sont pas commencés.

| Module | Dossier | Rôle | État |
| --- | --- | --- | --- |
| M1 | [m1_cdm_orekit/](m1_cdm_orekit/) | Trajectoires Orekit, conjonction planifiée, séries de CDM synthétiques | Fait |
| M2 | [m2_images_blender/](m2_images_blender/) | Rendu d'images de satellites annotées (Blender, Cycles) | Fait pour un modèle de satellite, sans débris |
| M3 | [m3_kalman/](m3_kalman/) | Filtre de Kalman UKF sur mesures radar simulées | Fait, à régler sur les trajectoires de M1 |
| M4 | [m4_detection_yolov8/](m4_detection_yolov8/) | Détection YOLOv8n sur les images de M2 | Entraîné sur 500 images |
| M5 | (à créer) | Encodeur LSTM des séries de CDM | À faire |
| M6 | (à créer) | Encodeur d'images ResNet-50 | À faire |
| M7 | (à créer) | Fusion par attention croisée | À faire |
| M8 | (à créer) | Tête MLP de prédiction de Pc | À faire |
| M9 | (à créer) | Agent PPO de manœuvre | À faire |
| M10 | (à créer) | Interface VR Unreal Engine | À faire |
| M11 | (à créer) | Pont WebSocket vers UE5 | À faire |

L'application web de supervision est à part, dans `backend/` et `frontend/` à la racine du dépôt. Ses données sont fictives : aucun module n'y est encore raccordé.

## Contenu de chaque dossier

```text
modules/
├─ m1_cdm_orekit/
│  ├─ module1.ipynb            notebook (15 cellules), enregistré avec ses sorties
│  ├─ requirements.txt         dépendances, installables par pip
│  └─ module1_data/            sorties, non versionnées (dataset CSV et Excel, figures, éphémérides)
├─ m2_images_blender/
│  ├─ ASAMAAN_Satellite_Simulation.blend   scène du satellite
│  ├─ ASAMAAN_dataset_generator.py         génère images et annotations YOLO
│  ├─ ASAMAAN_check_labels.py              planche de contrôle des annotations
│  ├─ ASAMAAN_demo_video.py                vidéo de démonstration
│  └─ textures/                            textures de la Terre
├─ m3_kalman/
│  ├─ run_m3.py                chaîne complète : vérité, mesures radar, UKF, validation, export
│  ├─ asamaan_kalman/          le paquet Python
│  ├─ tests/                   5 tests
│  └─ exemples/                résultats de référence
└─ m4_detection_yolov8/
   ├─ ASAMAAN_module4_YOLOv8.ipynb         notebook d'entraînement (Google Colab)
   ├─ donnees/ASAMAAN_dataset/             500 images annotées produites par M2
   ├─ donnees/ASAMAAN_dataset_500.zip      le même jeu, au format attendu par le notebook
   └─ resultats/                           poids, courbes et métriques de l'entraînement
```

Les scripts Blender écrivent leurs sorties à côté du fichier `.blend` ouvert : les scènes, les scripts et `textures/` doivent donc rester dans le même dossier.

## Échanges entre modules

| De | Vers | Fichier | État |
| --- | --- | --- | --- |
| M1 | M3 | `m1_cdm_orekit/module1_data/ephemerides_*.csv` (EME2000, pas de 10 s) | Format accepté par M3 |
| M1 | M5 | `m1_cdm_orekit/module1_data/synthetic_cdm_dataset.csv` | Prêt |
| M2 | M4 | `m4_detection_yolov8/donnees/ASAMAAN_dataset_500.zip` | Utilisé |
| M3 | application web | `etats_estimes.json` au contrat `OrbitalState` | Non branché |

## Résultats connus

- **M1** : 10 000 événements × 7 CDM (70 000 lignes), 5 % d'événements à risque. Conjonction de démonstration retrouvée à 351 m pour 350 m planifiés.
- **M3** : sur son scénario interne, erreur de position de 7 à 23 m pendant les passages radar. Sur les trajectoires de M1, le bruit de processus par défaut est trop faible : `--q 1e-5` donne 61 m et 75 % des NEES dans les bornes.
- **M4** : sur le jeu de test, précision 0,978, rappel 0,973, mAP@0,5 de 0,976 et mAP@0,5:0,95 de 0,830. Le jeu ne contient qu'un seul modèle de satellite.
