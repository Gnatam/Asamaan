# Modules scientifiques d'ASAMAAN

Un dossier par module de la chaîne, nommé `m<numéro>_<rôle>_<outil>`. Les modules sans dossier ne sont pas commencés.

| Module | Dossier | Rôle | État |
| --- | --- | --- | --- |
| M1 | [m1_cdm_orekit/](m1_cdm_orekit/) | Trajectoires Orekit, conjonction planifiée, séries de CDM synthétiques | Fait |
| M2 | [m2_images_blender/](m2_images_blender/) | Rendu d'images de satellites annotées (Blender, Cycles) | Fait pour un modèle de satellite, sans débris |
| M3 | [m3_kalman/](m3_kalman/) | Filtre de Kalman UKF sur mesures radar simulées | Fait, à régler sur les trajectoires de M1 |
| M4 | [m4_detection_yolov8/](m4_detection_yolov8/) | Détection YOLOv8n sur les images de M2 | Entraîné sur 500 images, exécuté en direct par l'application |
| M5 | [m5_lstm_cdm/](m5_lstm_cdm/) | Encodeur LSTM des séries de CDM | Fait, exécuté en direct par l'application |
| M6 | [m6_resnet/](m6_resnet/) | Encodeur d'images ResNet-50 | Notebook SPEED+ prêt (Colab), affinage sur la bibliothèque à venir |
| M7 | [m7_fusion/](m7_fusion/) | Fusion par attention croisée | Données de paires conçues, bibliothèque d'images à rendre sur Colab |
| M8 | (à créer) | Tête MLP de prédiction de Pc | À faire |
| M9 | (à créer) | Agent PPO de manœuvre | À faire |
| M10 | (à créer) | Interface VR Unreal Engine | À faire |
| M11 | (à créer) | Pont WebSocket vers UE5 | À faire |

L'application web de supervision est à part, dans `backend/` et `frontend/` à la racine du dépôt. Les modules M1 à M5 y sont raccordés (voir plus bas) ; le reste de ses données est fictif.

## Contenu de chaque dossier

```text
modules/
├─ m1_cdm_orekit/
│  ├─ module1.ipynb            notebook (15 cellules), enregistré avec ses sorties
│  ├─ requirements.txt         dépendances, installables par pip
│  └─ module1_data/            sorties, non versionnées (dataset CSV et Excel, figures, éphémérides, CDM de la conjonction de référence)
├─ m2_images_blender/
│  ├─ ASAMAAN_Satellite_Simulation.blend   scène du satellite
│  ├─ ASAMAAN_dataset_generator.py         génère images et annotations YOLO
│  ├─ ASAMAAN_check_labels.py              planche de contrôle des annotations
│  ├─ ASAMAAN_demo_video.py                vidéo de démonstration
│  ├─ ASAMAAN_bibliotheque_objets.py       bibliothèque d'objets (satellite, fragment, étage) pour la fusion
│  ├─ colab_bibliotheque.ipynb             rendu de la bibliothèque sur Colab (Blender 5.1, GPU)
│  └─ textures/                            textures de la Terre
├─ m3_kalman/
│  ├─ run_m3.py                chaîne complète : vérité, mesures radar, UKF, validation, export
│  ├─ asamaan_kalman/          le paquet Python
│  ├─ tests/                   5 tests
│  └─ exemples/                résultats de référence
└─ m4_detection_yolov8/
   ├─ ASAMAAN_module4_YOLOv8.ipynb         notebook d'entraînement (Google Colab)
   ├─ export_onnx.py                       export du modèle au format ONNX, pour l'application
   ├─ requirements.txt                     dépendances de l'export (Ultralytics, PyTorch, ONNX)
   ├─ donnees/ASAMAAN_dataset/             500 images annotées produites par M2
   ├─ donnees/ASAMAAN_dataset_500.zip      le même jeu, au format attendu par le notebook
   └─ resultats/                           poids, courbes et métriques de l'entraînement
├─ m5_lstm_cdm/
│  ├─ module5_lstm.ipynb       notebook (12 cellules), enregistré avec ses sorties
│  ├─ module5_kelvins.ipynb    même modèle sur les CDM réels de l'ESA (données dans donnees_kelvins/, non versionnées)
│  ├─ requirements.txt         dépendances (PyTorch, scikit-learn, ONNX)
│  └─ resultats/               modèle (PyTorch et ONNX), normalisation, métriques, figures
└─ m7_fusion/
   ├─ README.md                choix des données de fusion (jumelage par objet), coût Colab, étapes
   └─ construire_paires.py     associe à chaque rencontre du module 1 un objet de la bibliothèque du module 2
```

Les scripts Blender écrivent leurs sorties à côté du fichier `.blend` ouvert : les scènes, les scripts et `textures/` doivent donc rester dans le même dossier.

## Échanges entre modules

| De | Vers | Fichier | État |
| --- | --- | --- | --- |
| M1 | M3 | `m1_cdm_orekit/module1_data/ephemerides_*.csv` (EME2000, pas de 10 s) | Format accepté par M3 |
| M1 | M5 | `m1_cdm_orekit/module1_data/synthetic_cdm_dataset.csv` et `cdm_conjonction_reference.csv` | Utilisé |
| M2 | M4 | `m4_detection_yolov8/donnees/ASAMAAN_dataset_500.zip` | Utilisé |
| M1, M2, M3, M4, M5 | application web | `backend/data/modules_snapshot.json`, produit par `modules/export_application.py` | Branché |
| M2, M4 | application web | images de `m4_detection_yolov8/donnees/ASAMAAN_dataset/` et modèle `resultats/yolov8n/weights/best.onnx` | Détection en direct |

## Résultats connus

- **M1** : 10 000 événements × 7 CDM (70 000 lignes), 5 % d'événements à risque. Conjonction de démonstration retrouvée à 32 m pour 20 m planifiés : vue par le filtre du module 3, sa Pc vaut 1,7 × 10⁻³ (critique).
- **M3** : sur son scénario interne, erreur de position de 7 à 23 m pendant les passages radar. Sur les trajectoires de M1, le bruit de processus par défaut est trop faible : `--q 1e-5` donne 61 m et 75 % des NEES dans les bornes.
- **M5** : sur 1 500 rencontres de test, AUC-ROC 0,987 et AUC-PR 0,845 ; précision 0,639 et rappel 0,827 (13 rencontres dangereuses manquées sur 75, contre 8 pour la règle « médiane des 7 distances < 100 m »). `CNJ-2026-100` est jugée dangereuse (score 0,750). Sur les CDM réels de l'ESA (Kelvins, test officiel de 2 167 rencontres), le LSTM résiduel classe mieux que la référence du challenge (AUC-PR 0,705 contre 0,665) mais en manque plus à son seuil (F2 0,678 contre 0,739).
- **M4** : sur le jeu de test, précision 0,978, rappel 0,973, mAP@0,5 de 0,976 et mAP@0,5:0,95 de 0,830. Le jeu ne contient qu'un seul modèle de satellite.

## Mettre à jour l'application

L'application web lit un instantané des modules, `backend/data/modules_snapshot.json`. Pour le régénérer après avoir relancé le notebook du module 1 :

```powershell
modules\m1_cdm_orekit\.venv\Scripts\python.exe modules\export_application.py
```

Le script filtre les deux trajectoires Orekit avec le module 3, calcule la Pc de référence (Foster) à partir des covariances du filtre, et reprend les métriques des modules 2 et 4. Il faut ensuite redémarrer le backend.

## Détection optique en direct (M2 et M4)

La page « Chaîne » de l'application, sur les modules 2 et 4, contient un banc de détection : l'API exécute le modèle YOLOv8n du module 4 sur une image du module 2 (ou sur une image importée) et affiche ses boîtes à côté de l'annotation de référence.

Le backend lit le modèle au format ONNX avec ONNX Runtime, sans PyTorch. Pour produire ce fichier après un nouvel entraînement :

```powershell
python -m venv modules\m4_detection_yolov8\.venv
modules\m4_detection_yolov8\.venv\Scripts\python.exe -m pip install -r modules\m4_detection_yolov8\requirements.txt
modules\m4_detection_yolov8\.venv\Scripts\python.exe modules\m4_detection_yolov8\export_onnx.py
```

Le script vérifie que les modèles PyTorch et ONNX donnent les mêmes boîtes. Le rendu Blender du module 2 ne tourne pas dans l'application : elle utilise les images déjà rendues.
