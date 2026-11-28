# ASAMAAN, module 3 : filtrage de Kalman des mesures radar

Ce module estime l'**état orbital** de chaque objet (position et vitesse en 3D, soit 6 grandeurs) et son **incertitude** (matrice de covariance 6 × 6), à partir de mesures radar bruitées. Il utilise un filtre de Kalman non parfumé (UKF, bibliothèque `filterpy`).

Sa sortie respecte le contrat `OrbitalState` de l'API ASAMAAN (`backend/models.py`). Elle sert ensuite :
- au module 6, qui fusionne radar et optique ;
- au calcul des probabilités de collision de référence qui étiquettent l'apprentissage du module 7.

## Résultats (scénario de 12 h, 8 objets, 4 stations radar)

Erreurs de position (RMSE) après convergence, c'est-à-dire après le 2e passage radar :

| Objet | Passages | Radar seul | Filtré (pendant les passages) | Toute la durée | NEES dans les bornes à 95 % | NIS moyen (théorie : 4) |
|---|---|---|---|---|---|---|
| SAT-001 | 9 | 483 m | 12 m | 22 m | 99 % | 4,1 |
| SAT-014 | 5 | 522 m | 7 m | 26 m | 100 % | 4,1 |
| SAT-023 | 3 | 370 m | 23 m | 545 m | 100 % | 4,4 |
| SAT-056 | 8 | 584 m | 8 m | 22 m | 94 % | 4,1 |
| SAT-081 | 4 | 485 m | 23 m | 532 m | 100 % | 4,4 |
| DEB-042 | 9 | 480 m | 8 m | 38 m | 99 % | 4,1 |
| DEB-116 | 5 | 544 m | 8 m | 66 m | 100 % | 4,1 |
| DEB-019 | 8 | 584 m | 8 m | 18 m | 82 % | 4,2 |

Ce que montre le tableau :
- **Pendant les passages**, le filtre divise l'erreur d'une mesure radar isolée par 20 à 70.
- **Entre deux passages**, l'erreur le long de la trace grandit, à cause de la traînée que le filtre ne modélise pas, puis elle est corrigée au passage suivant. SAT-023 et SAT-081, bas (477 km) et peu observés (3 à 4 passages), en souffrent le plus.
- **La covariance est cohérente** : le NIS moyen vaut environ 4, la valeur théorique pour 4 mesures, et le NEES reste dans ses bornes du χ² la plupart du temps. L'incertitude annoncée par le filtre correspond donc à son erreur réelle. C'est indispensable pour calculer ensuite une probabilité de collision.

Les graphiques de SAT-001 sont dans `exemples/`.

## Lancer

```powershell
cd modules\m3_kalman
pip install -r requirements.txt
python run_m3.py                          # SAT-001 sur 12 h
python run_m3.py --all                    # les 8 objets
python run_m3.py --object DEB-042 --hours 24
python -m pytest tests -q                 # 5 tests
```

Chaque objet produit un dossier `resultats/<objet>/` qui contient :

| Fichier | Contenu |
|---|---|
| `verite.csv` | trajectoire de référence (format d'échange ci-dessous) |
| `etats_estimes.json` | état et covariance toutes les 60 s, au format `OrbitalState` |
| `metriques.json` | RMSE, NEES, NIS, contrôle de la covariance |
| `erreurs_rsw.png`, `erreurs_rsw_apres_convergence.png` | erreur radiale, le long de la trace, normale, avec l'enveloppe ±3σ |
| `nees.png`, `mesures_vs_filtre.png` | cohérence et gain du filtre |

## Méthode

1. **Vérité terrain** (`simulate.py`) : propagation RK4, gravité 2 corps + J2 + traînée atmosphérique (atmosphère exponentielle de Vallado, Cd = 2,2). Elle remplace le module 1 tant que ses éphémérides GMAT/Orekit ne sont pas branchées.
2. **Mesures radar** (`radar.py`) : 4 stations (Dakar, Kourou, Toulouse, Tromsø), une mesure toutes les 10 s au-dessus de 10° d'élévation. Chaque mesure contient la distance (σ = 20 m), l'azimut et l'élévation (σ = 0,015°) et la vitesse radiale (σ = 0,2 m/s).
3. **Filtre** (`filter.py`) : UKF avec le modèle 2 corps + J2, sans traînée : le filtre ne connaît pas toute la physique, comme en réalité. La différence est absorbée par le bruit de processus Q (accélération blanche). Q est réglé par le NEES selon la traînée estimée : q = 3 200 · a²<sub>traînée</sub>.
   - Points sigma de Merwe (α = 0,1, β = 2, κ = 0).
   - L'azimut est traité sur le cercle, dans la différence comme dans la moyenne.
   - Les points sigma sont régénérés avant chaque mise à jour qui ne suit pas une prédiction.
4. **Validation** (`metrics.py`) :
   - RMSE de la position et de la vitesse ;
   - NEES (6 degrés de liberté) et NIS (4 degrés de liberté) comparés à leurs bornes du χ² à 95 % ;
   - contrôle que la covariance reste symétrique et définie positive.

**Hypothèses à citer dans le rapport** :
- l'état initial est connu à 1 km et 1 m/s près, comme après une détermination d'orbite initiale ;
- le passage du repère inertiel au repère terrestre se fait par une simple rotation (GMST), sans précession, nutation ni mouvement du pôle. La même convention sert à la simulation et au filtre, donc elle n'introduit pas de biais entre eux.

## Brancher le module 1

Format d'échange (CSV), repère inertiel, mètres et m/s :

```text
t_s,utc,x_m,y_m,z_m,vx_mps,vy_mps,vz_mps
0.000,2026-11-20T00:00:00Z,-4369821.123,4806611.457,...
```

Exportez les éphémérides GMAT/Orekit dans ce format, avec un pas de 10 s, puis :

```powershell
python run_m3.py --truth-csv chemin\vers\ephemerides.csv
```

## Suite

- Remplacer la vérité par les éphémérides du module 1.
- Injecter `etats_estimes.json` dans l'API, à la place de `backend/demo_data.py`.
- Calculer la Pc de référence (méthode de Foster ou de Chan) à partir des états et covariances de deux objets au TCA : ce sont les étiquettes du module 7.
