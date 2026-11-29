# ASAMAAN

*La clairvoyance au service de l’orbite.* « Asamaan » signifie « ciel » en wolof.

Fusion radar et optique par apprentissage automatique pour l'évitement autonome de collisions en orbite basse (LEO).

Projet de l'École Polytechnique de Thiès, Département Génie Informatique et Télécommunications.

Auteurs : Mouhamadoul Moustapha DIAGNE, Gnatam GAYE.

## Chaîne de traitement

| Module | Rôle | État |
| --- | --- | --- |
| M1 | Génération de CDM synthétiques (Orekit) | Fait, voir `modules/m1_cdm_orekit/` |
| M2 | Rendu d'images de satellites (Blender) | Fait pour un modèle de satellite, voir `modules/m2_images_blender/` |
| M3 | Filtre de Kalman (UKF) | Fait, voir `modules/m3_kalman/` |
| M4 | Détection (YOLOv8n) | Entraîné sur 500 images, voir `modules/m4_detection_yolov8/` |
| M5 | Encodeur LSTM des séries de CDM | Fait, voir `modules/m5_lstm_cdm/` |
| M6 | Extraction visuelle (ResNet-50) | À faire |
| M7 | Fusion par attention croisée | À faire |
| M8 | Tête MLP avec Focal Loss | À faire |
| M9 | Décision par PPO | À faire |
| M10 | Visualisation UE5.4, Cesium, OpenXR (Meta Quest 3) | À faire |
| M11 | Pont WebSocket | À faire |

## Contenu du dépôt

- `modules/` : un dossier par module scientifique ; l'index et l'état de chacun sont dans `modules/README.md`.
- `backend/` et `frontend/` : l'application web de supervision, raccordée aux modules 1 à 5 (le reste du scénario est fictif).
- `docs/pdf/` : documents du projet (concepts théoriques, modélisation UML, explication du module 1, dimensionnement des ressources).
- `docs/latex/` : sources LaTeX de ces documents.

> **Révision de novembre 2026.** Les sources `concepts_theoriques.tex` et
> `rapport_fusion_radar_optique.tex` (v1.1) ont été corrigées et harmonisées.
> Le 28 novembre 2026, `module1_explication.tex` a été mis à jour pour suivre le
> notebook (wrapper `orekit-jpype`, conjonction planifiée, détection affinée,
> export Excel et export vers le module 3). Dans les cinq sources, l'ancien nom
> du projet a été remplacé par Asamaan et les tirets cadratins ont été retirés.
> Les PDF de `docs/pdf/` datent d'avant ces révisions et doivent être recompilés
> (deux passes `pdflatex`, ou Overleaf).

## Valeurs de référence du projet

Ces valeurs sont communes à tous les documents ; toute modification doit être
répercutée partout.

| Sujet | Valeur retenue |
| --- | --- |
| LEO | 160 à 2 000 km |
| Scénarios M1 | SSO 700 km, inclinaison 98,6°, 10 000 événements × 7 CDM |
| Bruit RTN | σr = 100 m, σt = 500 m, σn = 200 m |
| Pc analytique (baseline) | Foster, r_HB = 10 m ; Chan en alternative rapide |
| Branche radar | LSTM 2 × 64, 12 features par CDM, T = 7 (jusqu'à 14) |
| Branche optique | YOLOv8n puis ResNet-50, carte 7 × 7 → 49 vecteurs de dimension 128 |
| Fusion | Attention croisée bidirectionnelle sur séquences, 4 têtes |
| Seuils de Pc | 10⁻⁵ surveillance, 10⁻⁴ validation opérateur, 10⁻³ automatique |
| Agent RL | PPO, état 9D, Δv RTN borné à ±5 cm/s, poids de récompense positifs |
| Pont Python ↔ UE5 | WebSocket JSON, un message toutes les 500 ms |

## Datasets prévus

SPEED+, SPEED-UE-Cube, NCSTP, Kelvins CDM, SpaceTrack-TimeSeries, VCM. Les données ne sont pas versionnées dans ce dépôt (voir `.gitignore`).

## Lancer les modules

Chaque module a son mode d'emploi dans son dossier : voir `modules/README.md`.

## Application web : Mission Control (React + TypeScript + FastAPI + WebSocket)

**Prototype full-stack d’ASAMAAN.** Centre de mission spatial avec authentification par rôle, globe orbital 3D, frise des approches, plan de rencontre, circuit de décision des manœuvres et journal d'audit.

> **Important :** la conjonction critique `CNJ-2026-100` et ses deux objets viennent des modules réels (trajectoires Orekit du module 1, états et covariances du filtre de Kalman du module 3, Pc de référence de Foster). Sa série de CDM (module 1) est lue en direct par le LSTM du module 5. La page « Chaîne » affiche les résultats mesurés des modules 1 à 5 et exécute en direct le détecteur YOLOv8n du module 4 sur les images du module 2. Tout le reste est **fictif** : les autres objets et conjonctions, les manœuvres (PPO non raccordé) et les modules 6 à 11. Aucune action ne commande un satellite réel.

### Prérequis

- Node.js 20+, npm ; Python 3.11+ ; VS Code recommandé.

### Démarrage sous Windows (PowerShell)

**Terminal 1 : Backend FastAPI**

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

**Terminal 2 : Front-End React** (dossier `frontend/`)

```powershell
cd frontend
npm install
npm run dev
```

Ouvrir **http://localhost:5173**. Documentation API : **http://127.0.0.1:8000/docs**.

Sans backend lancé, le front bascule automatiquement en **scénario local** : mêmes règles métier, données conservées dans le navigateur (bouton de réinitialisation dans Administration).

### Parcours d'accès

- **Accueil** (`/#/accueil`) : présentation du projet, boutons « Se connecter » et « Créer un compte ».
- **Connexion** (`/#/login`) : e-mail et mot de passe, « Se souvenir de moi » (session conservée après fermeture du navigateur), comptes de démonstration en un clic.
- **Créer un compte** (`/#/signup`) : la demande crée un compte **en attente**. L'administrateur l'accepte (en choisissant le rôle) ou la refuse dans Administration ; avant cela, la connexion est refusée avec un message explicite.

Les comptes créés via l'API sont gardés en mémoire : ils disparaissent au redémarrage du backend. En scénario local, ils sont conservés dans le navigateur (mot de passe haché en SHA-256).

### Comptes de démonstration

Mot de passe commun : `asamaan-demo` (modifiable avec la variable `ASAMAAN_DEMO_PASSWORD`).

| Rôle | Adresse | Ce qu'il fait |
|---|---|---|
| Opérateur de veille | operateur@asamaan.space | Surveille, prend en charge les alertes, **exécute** les manœuvres approuvées |
| Analyste SSA | analyste@asamaan.space | Qualifie les conjonctions, **transmet** les cas à risque, lit la chaîne radar–optique |
| Ingénieur dynamique du vol | ingenieur@asamaan.space | **Simule** les manœuvres et les **soumet** à la direction |
| Directeur de mission | directeur@asamaan.space | **Approuve ou rejette** (motif obligatoire pour un rejet), rapports, audit |
| Administrateur | admin@asamaan.space | Comptes, matrice des droits, état des modules M1 à M11, audit |

#### Scénario de démonstration conseillé (jury)

1. **Analyste** : vue d'ensemble, puis « Transmettre » sur SAT-100 / DEB-100 (la conjonction issue des modules réels ; SAT-001 / DEB-042 est son équivalent fictif).
2. **Ingénieur** : « Préparer une manœuvre », puis « Simuler la manœuvre », puis « Soumettre à la direction ».
3. **Directeur** : Manœuvres, saisir un motif, puis « Approuver ».
4. **Opérateur** : « Exécuter ». La conjonction passe en « Traitée » et ses alertes sont closes.
5. **Administrateur** ou **Directeur** : le journal d'audit retrace tout le circuit.

### Architecture

```text
React + TypeScript (Vite), dans frontend/src/
  ├─ state/session.tsx   connexion, jeton, choix API / scénario local
  ├─ state/mission.tsx   chargement, actions métier, WebSocket + reconnexion, notifications
  ├─ lib/backend.ts      contrat MissionBackend : HttpBackend (FastAPI) | LocalBackend (navigateur)
  ├─ lib/roles.ts        rôles, espaces visibles, matrice des droits (miroir du backend)
  ├─ components/         Shell, Globe3D (three.js), frise TCA, plan de rencontre, séquence de démarrage
  └─ pages/              Login, Dashboard (variante par rôle), Orbit, Objects, Conjunctions,
                         Alerts, Maneuvers, Pipeline, Reports, Admin, Profile
                        │
                HTTP (Bearer) + WebSocket (?token=)
                        │
FastAPI (backend/main.py)
  ├─ POST /api/auth/login | register   GET /api/auth/me
  ├─ GET  /api/access-requests ; POST /api/access-requests/{email}/approve | reject   administrateur
  ├─ GET  /api/overview | satellites | conjunctions | alerts | maneuvers | modules
  ├─ POST /api/alerts/{id}/acknowledge            opérateur, analyste
  ├─ POST /api/conjunctions/{id}/escalate         analyste
  ├─ POST /api/maneuvers/simulate | {id}/submit   ingénieur
  ├─ POST /api/maneuvers/{id}/decision            directeur
  ├─ POST /api/maneuvers/{id}/execute             opérateur
  ├─ GET  /api/detection/status | images ; POST /api/detection/run   YOLOv8n (M4) sur les images de M2
  ├─ GET  /api/users                              administrateur
  ├─ GET  /api/audit                              administrateur, directeur
  └─ WS   /ws/events?token=…
                        │
   auth.py (PBKDF2 + jeton HMAC-SHA256, 8 h, verrouillage après 5 échecs)
   service.py (état en mémoire, transitions de workflow, audit)
                        │
                Données fictives (demo_data.py)
```

Circuit d'une manœuvre : `simulated → submitted → approved | rejected → executed`. Toute transition hors de cet ordre renvoie **409**.

Événements WebSocket : `connection.ready`, `simulation.tick` (5 s), `alert.updated`, `conjunction.updated`, `maneuver.evaluated`, `maneuver.updated`.

### Contrats pour les modules scientifiques

Le modèle `OrbitalState` (`backend/models.py`) :

- `timestamp` : instant UTC ISO 8601 ;
- `frame` : référentiel EME2000, GCRF ou ITRF ;
- `position_m`, `velocity_mps` : vecteurs 3D en unités SI ;
- `covariance_6x6` : matrice 6 × 6 (vérifier symétrie et positivité semi-définie à l'intégration Kalman).

`SpaceObject` porte aussi `raan_deg` et `phase_deg`, utilisés par la vue 3D.

#### Étapes suivantes

1. Fait : les trajectoires Orekit du module 1 et les états du module 3 alimentent la conjonction `CNJ-2026-100` (voir `backend/module_data.py`).
2. Fait : les métriques des modules 1 à 4 s'affichent dans la page « Chaîne », et le détecteur du module 4 y tourne en direct (ONNX Runtime, `backend/detection.py`).
3. Fait : l'encodeur LSTM du module 5 lit la série de CDM de `CNJ-2026-100` (ONNX Runtime, `backend/cdm_model.py`).
4. Synchroniser les observations radar et optiques avant la fusion (module 7).
5. Brancher le module 8 en distinguant score et probabilité calibrée.
6. Remplacer **uniquement** `MissionService.simulate()` par PPO / ColAvGym / Orekit (module 9).
7. Connecter Unreal Engine / OpenXR au flux `/ws/events` (modules 10 et 11).

### Vérification

```bash
npm --prefix frontend run build
python -m pytest backend/tests -q
```

### Sécurité et déploiement

- Définir `ASAMAAN_SECRET` (sinon un secret aléatoire est généré à chaque démarrage et les sessions sont invalidées).
- Les comptes sont en mémoire : pour un vrai déploiement, prévoir une base de données ou un fournisseur d'identité (OIDC), HTTPS/WSS et un CORS restreint.
- Le mode « scénario local » valide le mot de passe dans le navigateur : il ne sert qu'à la démonstration hors ligne.
