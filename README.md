# ASAMAAN — Mission Control (React + TypeScript + FastAPI + WebSocket)

*La clairvoyance au service de l’orbite.* « Asamaan » signifie « ciel » en wolof (projet anciennement nommé SORA).

**Prototype full-stack d’ASAMAAN.** Centre de mission spatial avec authentification par rôle, globe orbital 3D, frise des approches, plan de rencontre, circuit de décision des manœuvres et journal d'audit.

> **Important :** télémétrie, probabilités de collision, covariances, sorties de modèles et manœuvres sont **fictives**. Kalman, Orekit, YOLOv8, Cross-Attention, PPO et Unreal Engine ne sont **pas encore raccordés**. Aucune action ne commande un satellite réel.

## Prérequis

- Node.js 20+, npm ; Python 3.11+ ; VS Code recommandé.

## Démarrage sous Windows (PowerShell)

**Terminal 1 — Backend FastAPI**

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

**Terminal 2 — Front-End React**

```powershell
npm install
npm run dev
```

Ouvrir **http://localhost:5173**. Documentation API : **http://127.0.0.1:8000/docs**.

Sans backend lancé, le front bascule automatiquement en **scénario local** : mêmes règles métier, données conservées dans le navigateur (bouton de réinitialisation dans Administration).

## Parcours d'accès

- **Accueil** (`/#/accueil`) : présentation du projet, boutons « Se connecter » et « Créer un compte ».
- **Connexion** (`/#/login`) : e-mail et mot de passe, « Se souvenir de moi » (session conservée après fermeture du navigateur), comptes de démonstration en un clic.
- **Créer un compte** (`/#/signup`) : la demande crée un compte **en attente**. L'administrateur l'accepte (en choisissant le rôle) ou la refuse dans Administration ; avant cela, la connexion est refusée avec un message explicite.

Les comptes créés via l'API sont gardés en mémoire : ils disparaissent au redémarrage du backend. En scénario local, ils sont conservés dans le navigateur (mot de passe haché en SHA-256).

## Comptes de démonstration

Mot de passe commun : `asamaan-demo` (modifiable avec la variable `ASAMAAN_DEMO_PASSWORD`).

| Rôle | Adresse | Ce qu'il fait |
|---|---|---|
| Opérateur de veille | operateur@asamaan.space | Surveille, prend en charge les alertes, **exécute** les manœuvres approuvées |
| Analyste SSA | analyste@asamaan.space | Qualifie les conjonctions, **transmet** les cas à risque, lit la chaîne radar–optique |
| Ingénieur dynamique du vol | ingenieur@asamaan.space | **Simule** les manœuvres et les **soumet** à la direction |
| Directeur de mission | directeur@asamaan.space | **Approuve ou rejette** (motif obligatoire pour un rejet), rapports, audit |
| Administrateur | admin@asamaan.space | Comptes, matrice des droits, état des modules M1–M10, audit |

### Scénario de démonstration conseillé (jury)

1. **Analyste** : vue d'ensemble, puis « Transmettre » sur SAT-001 / DEB-042.
2. **Ingénieur** : « Préparer une manœuvre », puis « Simuler la manœuvre », puis « Soumettre à la direction ».
3. **Directeur** : Manœuvres, saisir un motif, puis « Approuver ».
4. **Opérateur** : « Exécuter ». La conjonction passe en « Traitée » et ses alertes sont closes.
5. **Administrateur** ou **Directeur** : le journal d'audit retrace tout le circuit.

## Architecture

```text
React + TypeScript (Vite)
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

## Contrats pour les modules scientifiques

Le modèle `OrbitalState` (`backend/models.py`) :

- `timestamp` : instant UTC ISO 8601 ;
- `frame` : référentiel EME2000, GCRF ou ITRF ;
- `position_m`, `velocity_mps` : vecteurs 3D en unités SI ;
- `covariance_6x6` : matrice 6 × 6 (vérifier symétrie et positivité semi-définie à l'intégration Kalman).

`SpaceObject` porte aussi `raan_deg` et `phase_deg`, utilisés par la vue 3D.

### Étapes suivantes

1. Remplacer `backend/demo_data.py` par les trajectoires Orekit du module 1.
2. Brancher la sortie du module 3 (état + covariance + horodatage).
3. Synchroniser les observations radar et optiques avant la fusion (module 6).
4. Brancher le module 7 en distinguant score et probabilité calibrée.
5. Remplacer **uniquement** `MissionService.simulate()` par PPO / ColAvGym / Orekit (module 8).
6. Connecter Unreal Engine / OpenXR au flux `/ws/events` (modules 9 et 10).

## Vérification

```bash
npm run build
python -m pytest backend/tests -q
```

## Sécurité et déploiement

- Définir `ASAMAAN_SECRET` (sinon un secret aléatoire est généré à chaque démarrage et les sessions sont invalidées).
- Les comptes sont en mémoire : pour un vrai déploiement, prévoir une base de données ou un fournisseur d'identité (OIDC), HTTPS/WSS et un CORS restreint.
- Le mode « scénario local » valide le mot de passe dans le navigateur : il ne sert qu'à la démonstration hors ligne.
