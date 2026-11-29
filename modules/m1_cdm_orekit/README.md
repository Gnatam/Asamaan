# ASAMAAN, module 1 : trajectoires Orekit et CDM synthétiques

Ce module produit les données de la branche radar :

- il propage un satellite et un débris en orbite héliosynchrone à 700 km avec Orekit (gravité 20 × 20, traînée NRLMSISE-00, pression de radiation solaire) ;
- il planifie une conjonction entre les deux, puis la retrouve par détection ;
- il génère 10 000 séries de 7 CDM bruités, avec la probabilité de collision de Foster ;
- il exporte les trajectoires au format du module 3.

## Lancer

Prérequis : Python 3.12 et un JDK (variable `JAVA_HOME` définie). Conda n'est pas nécessaire.

```powershell
cd modules\m1_cdm_orekit
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m notebook module1.ipynb
```

Pour tout exécuter sans ouvrir l'interface (environ 12 minutes) :

```powershell
python -m nbconvert --to notebook --execute --inplace --ExecutePreprocessor.timeout=-1 module1.ipynb
```

Si Windows bloque `jupyter.exe` (stratégie de contrôle d'application), utiliser comme ci-dessus la forme `python -m ...`.

## Sorties

Le notebook crée un dossier `module1_data/`, non versionné :

| Fichier | Contenu |
| --- | --- |
| `synthetic_cdm_dataset.csv` et `.xlsx` | 10 000 événements × 7 CDM (70 000 lignes, 22 colonnes) |
| `normalisation_stats.json` | Statistiques de normalisation pour le LSTM (M5) |
| `conjunction_detection.png` | Conjonction planifiée, propagée par Orekit et retrouvée par la détection |
| `dataset_analysis.png` | Six graphiques de contrôle du dataset |
| `ephemerides_sat1.csv`, `ephemerides_debris.csv` | Trajectoires au format d'échange du module 3 (EME2000, pas de 10 s, 24 h autour du TCA) |
| `cdm_conjonction_reference.csv` | Les 7 CDM synthétiques de la conjonction de démonstration, lus par le LSTM du module 5 |

## Résultats

- Conjonction de démonstration : TCA à 36,550 h, distance de passage de 32 m (20 m planifiés), vitesse relative de 11,81 km/s.
- Dataset : 9 500 événements à faible risque et 500 à risque élevé (distance de passage réelle inférieure à 100 m).

## Limites à connaître

- Les 70 000 CDM sont tirés statistiquement (distance de passage log-normale, bruit croissant avec l'éloignement du TCA). Seule la paire de démonstration des cellules 5 à 7 est propagée par Orekit.
- Le modèle de bruit ramène à 0 toute distance de passage mesurée négative : environ un tiers des CDM à risque ont ainsi une distance mesurée nulle.
- Le dataset exporte 8 features pour le LSTM, alors que le rapport en prévoit 12.

## Passer les trajectoires au module 3

```powershell
cd ..\m3_kalman
python run_m3.py --truth-csv ..\m1_cdm_orekit\module1_data\ephemerides_sat1.csv --q 1e-5
```

L'explication détaillée du notebook, cellule par cellule, est dans `docs/latex/module1_explication.tex`.
