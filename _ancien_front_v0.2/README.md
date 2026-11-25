# SORA — Mission Control (React + TypeScript + FastAPI + WebSocket)

**Prototype full-stack de SORA (Safe Orbit Risk Assessment).** Interface de supervision spatiale avec design cosmique sombre, sidebar verticale, navigation animée, recherches, filtres, graphiques et simulations de démonstration.

> **Important :** télémétrie, probabilités de collision, covariances, sorties de modèles et manœuvres sont **fictives**. Kalman, Orekit, YOLOv8, Cross-Attention, PPO et Unreal Engine ne sont **pas encore raccordés**. Aucune action ne commande un satellite réel.

## Prérequis

- Node.js 20+, npm ; Python 3.11+ ; VS Code recommandé.

## Démarrage sous Windows (PowerShell)

Depuis la racine du ZIP décompressé :

**Terminal 1 — Backend FastAPI**

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Sous Linux/macOS, l'activation équivalente est `source .venv/bin/activate`.

**Terminal 2 — Front-End React**

```powershell
npm install
npm run dev
```

Ouvrir **http://localhost:5173**. Documentation API : **http://127.0.0.1:8000/docs**. Vite relaie `/api` et `/ws` vers FastAPI en développement.

### Avec Docker (facultatif)

```bash
docker compose up --build
```

Les deux services sont alors exposés sur les mêmes ports. Le backend n'est qu'un service de démonstration.

## Architecture

```text
React + TypeScript (Vite)
  ├─ Pages : dashboard, satellites, conjonctions, alertes, analyse,
  │          manœuvres, viewer, rapports, paramètres
  ├─ lib/api.ts : client REST
  ├─ hooks/useMission.ts : chargement, fallback, WebSocket et reconnexion
  └─ composants : layout, tableaux, graphiques SVG, globe illustratif
                        │
                HTTP + WebSocket
                        │
FastAPI (backend/main.py)
  ├─ GET  /api/health
  ├─ GET  /api/overview
  ├─ GET  /api/satellites + /{id}
  ├─ GET  /api/conjunctions + /{id}
  ├─ GET  /api/alerts
  ├─ POST /api/alerts/{id}/acknowledge
  ├─ GET  /api/maneuvers
  ├─ POST /api/maneuvers/simulate
  └─ WS   /ws/events
                        │
          MissionService (mémoire)
                        │
             Données fictives
```

WebSocket : `connection.ready`, `simulation.tick` (toutes les 5 secondes), `alert.updated`, `maneuver.evaluated`. Chaque événement possède `type`, `timestamp` et `payload`. Le navigateur reconnecte avec un délai progressif après coupure.

## Contrats pour les modules scientifiques

Le modèle `OrbitalState` (dans `backend/models.py`) possède :

- `timestamp` : instant UTC ISO 8601 ;
- `frame` : référentiel EME2000, GCRF ou ITRF ;
- `position_m` : vecteur de 3 positions en mètres ;
- `velocity_mps` : vecteur de 3 vitesses en mètres par seconde ;
- `covariance_6x6` : matrice de 6 lignes × 6 colonnes.

À l'intégration Kalman, vérifier aussi la symétrie et la positivité semi-définie de la covariance. Les valeurs de risque physique doivent être calibrées et validées avant usage.

### Étapes suivantes

1. Remplacer `backend/demo_data.py` par les trajectoires et observations Orekit du module 1.
2. Brancher la sortie du module 3 Kalman (état + covariance + horodatage).
3. Synchroniser les observations radar et optiques avant la fusion.
4. Brancher les prédictions du module Pc, en distinguant scores et probabilités calibrées.
5. Remplacer **uniquement** `MissionService.simulate()` par la logique PPO/ColAvGym/Orekit, avec contrôles de faisabilité et risques secondaires.
6. Connecter Unreal Engine/OpenXR via un bridge WebSocket séparé.

## Vérification

```bash
npm run build
python -m pytest backend/tests -q
```

## Déploiement et sécurité

Le site hébergé est un build **frontend uniquement** ; sans API publique accessible, il utilise un jeu de données local de secours. Le backend est conçu pour être lancé localement. Pour le déployer, prévoir HTTPS/WSS, CORS configuré, authentification serveur et persistance. Les rôles utilisateurs, l'historique durable et la VR restent à développer. **Ne pas exposer publiquement les routes d'écriture non authentifiées.**

### Dossiers

- `src/` : composants et pages React / TypeScript.
- `backend/` : FastAPI, schémas Pydantic, données fictives, tests.
- `dist/` : build statique de production.
- `docker-compose.yml` : démarrage optionnel par conteneurs.
