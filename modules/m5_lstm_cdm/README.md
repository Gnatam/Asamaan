# Module 5 : encodeur LSTM des séries de CDM

Deux notebooks : `module5_lstm.ipynb` sur les CDM synthétiques du module 1, `module5_kelvins.ipynb` sur les CDM réels de l'ESA (Kelvins).

Branche radar de la fusion. Pour chaque rencontre, le module 1 fournit 7 messages de conjonction (CDM), un par jour jusqu'au TCA. Un LSTM 2 × 64 les lit dans l'ordre et les résume en un vecteur de 64 valeurs, destiné à la fusion par attention croisée (module 7).

En attendant la fusion, une petite tête de classification est entraînée avec le LSTM pour prédire si la rencontre est dangereuse (distance réelle inférieure à 100 m). Sa sortie est un **score**, pas une probabilité calibrée (ce sera le rôle du module 8).

## Lancer

```powershell
python -m venv modules\m5_lstm_cdm\.venv
modules\m5_lstm_cdm\.venv\Scripts\python.exe -m pip install -r modules\m5_lstm_cdm\requirements.txt
cd modules\m5_lstm_cdm
.venv\Scripts\python.exe -m nbconvert --to notebook --execute --inplace module5_lstm.ipynb
```

Entrées : `../m1_cdm_orekit/module1_data/synthetic_cdm_dataset.csv` et `cdm_conjonction_reference.csv` (notebook du module 1). L'entraînement prend environ 20 secondes sur processeur.

## Méthode

- 8 caractéristiques par CDM, celles préparées par le module 1 : jours avant le TCA, log10 de la distance mesurée, vitesse relative, log10 des 4 écarts-types, log10 de la Pc.
- Découpage par événement, stratifié : 7 000 / 1 500 / 1 500 rencontres, 5 % de dangereuses dans chaque jeu. Normalisation calculée sur l'entraînement seulement.
- Perte focale (alpha 0,75, gamma 2) contre le déséquilibre des classes, arrêt anticipé sur l'AUC-PR de validation.
- Seuil de décision choisi sur la validation (F2 maximal, le rappel compte double).

## Résultats sur le jeu de test (1 500 rencontres, 75 dangereuses)

| Méthode | AUC-ROC | AUC-PR | Précision | Rappel | F1 | Manquées |
| --- | --- | --- | --- | --- | --- | --- |
| LSTM 2 × 64 (ce module) | 0,987 | 0,845 | 0,639 | 0,827 | 0,721 | 13 |
| Médiane des 7 distances < 100 m | 0,979 | 0,692 | 0,515 | 0,893 | 0,654 | 8 |
| Distance du dernier CDM < 100 m | 0,967 | 0,545 | 0,470 | 0,827 | 0,599 | 13 |
| Pc du dernier CDM ≥ 10⁻⁴ | 0,875 | 0,281 | 0,155 | 0,813 | 0,261 | 14 |

Le LSTM classe mieux les rencontres que toutes les règles simples (AUC) et fait moins de fausses alertes. Mais à son seuil, il manque plus de rencontres dangereuses que la règle sur la médiane des distances (13 contre 8) : pour un usage opérationnel, il faudrait abaisser son seuil.

Conjonction réelle `CNJ-2026-100` (32 m) : score 0,750 pour un seuil de 0,511, donc jugée dangereuse.

## Sur de vrais CDM : le jeu Kelvins de l'ESA (`module5_kelvins.ipynb`)

Même architecture, entraînée et testée sur les CDM réels du *Collision Avoidance Challenge* de l'ESA (Kelvins, 2019) : 162 634 messages reçus entre 2015 et 2019, anonymisés.

Source : Uriot T., Izzo D., Martinez-Heras J., Letizia F., Siminski J., Merz K., *Collision Avoidance Challenge dataset*, Zenodo, [doi:10.5281/zenodo.4463683](https://doi.org/10.5281/zenodo.4463683), licence CC-BY 4.0.

**Tâche (règles du challenge).** À partir des CDM reçus au moins 2 jours avant le TCA, prévoir si le dernier CDM annoncera un risque élevé (log10 Pc ≥ −6).

**Méthode.**
- 12 caractéristiques par CDM, plus un indicateur de présence. Ce sont : temps avant TCA, risque, risque maximal estimé, distance, vitesse relative, distance de Mahalanobis et les 6 écarts-types de position. On garde au plus 14 CDM par série.
- Deux variantes : *LSTM seul* et *LSTM résiduel* (le score part du dernier risque connu, le LSTM apprend une correction).
- Chacune est un ensemble de 5 modèles entraînés en validation croisée. La variante et son seuil sont choisis sur les prédictions hors pli de l'entraînement ; le test officiel ne sert qu'à la mesure finale.

**Résultats sur le test officiel** (2 167 rencontres, 150 à risque élevé) :

| Méthode | AUC-ROC | AUC-PR | Précision | Rappel | F2 | Manquées |
| --- | --- | --- | --- | --- | --- | --- |
| LSTM résiduel (retenu) | **0,951** | **0,705** | **0,671** | 0,680 | 0,678 | 48 |
| LSTM seul | 0,942 | 0,635 | 0,657 | 0,447 | 0,477 | 83 |
| Dernier risque connu ≥ 10⁻⁶ (référence du challenge) | 0,944 | 0,665 | 0,646 | **0,767** | **0,739** | **35** |

**Ce qu'il faut en retenir.**
- Le LSTM résiduel **classe** mieux les rencontres que la référence : sa meilleure AUC-PR traduit un meilleur compromis précision-rappel sur l'ensemble des seuils.
- À son seuil, il **manque pourtant plus** de rencontres dangereuses (48 contre 35). Le seuil vient de l'entraînement, où le risque élevé ne concerne que 0,8 % des rencontres, contre 6,9 % au test. Ce changement de distribution est connu dans ce challenge, et la référence « dernier risque connu » y a été très difficile à battre.
- Seules 66 rencontres à risque élevé sont disponibles pour apprendre : c'est la limite principale.

**Obtenir les données.** Seule la partie « compétition » de l'archive Zenodo est utile (les 103 premiers Mo sur 221). Placer `train_data.csv`, `test_data.csv` et `test_data_private.csv` dans `donnees_kelvins/competition/`. Ce dossier n'est pas versionné.

L'application affiche ces résultats dans la page « Chaîne ». Elle n'applique pas ce modèle à `CNJ-2026-100` : les CDM synthétiques du module 1 n'ont pas les champs propres aux CDM de l'ESA (risque maximal estimé, distance de Mahalanobis).

## Limites

- Les données du module 1 sont synthétiques : l'étiquette dépend directement de la distance réelle, et les distances mesurées n'en sont qu'une version bruitée. Le problème est plus facile que sur de vrais CDM (Kelvins, par exemple).
- Les 4 écarts-types sont proportionnels entre eux dans le dataset du module 1 (corrélation de 1) : ils n'apportent qu'une information.
- Le projet prévoit 12 caractéristiques par CDM ; ce module utilise les 8 que le module 1 prépare.

## Fichiers produits (`resultats/`)

| Fichier | Contenu |
| --- | --- |
| `encodeur_lstm.pt` | poids PyTorch, seuil, liste des caractéristiques |
| `encodeur_lstm.onnx` | même modèle pour l'application (sorties : score et vecteur de 64 valeurs) |
| `normalisation.json` | moyennes et écarts-types de l'entraînement |
| `metriques_test.json` | métriques du LSTM et des règles de référence |
| `conjonction_reference.json` | série de CDM et score de `CNJ-2026-100` |
| `apprentissage.png`, `evaluation_test.png` | courbes d'apprentissage, ROC, précision-rappel, matrice de confusion |
| `kelvins/` | même contenu pour le modèle entraîné sur les CDM de l'ESA (ensemble de 5, ONNX, métriques, figure) |

L'application exécute `encodeur_lstm.onnx` avec ONNX Runtime (`backend/cdm_model.py`) sur la série de CDM de `CNJ-2026-100`.
