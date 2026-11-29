import { useState } from 'react';
import { useMission } from '../state/mission';
import type { PipelineModule } from '../types';
import { Chip, KV, OrbitLoader, PageHeader, Panel } from '../components/ui';
import { DetectionBench } from '../components/DetectionBench';

const STATUS = { validated: ['Raccordé', 'tone-ok'], demo: ['Simulé', 'tone-dawn'], pending: ['Non raccordé', 'tone-muted'] } as const;

/** Contrat d'entrée / sortie et métriques de validation attendues pour chaque module. */
const SPEC: Record<number, { inputs: string; outputs: string; metrics: [string, string][]; note?: string }> = {
  1: { inputs: 'Paramètres orbitaux, modèle de forces', outputs: 'Éphémérides de référence, scénarios de rapprochement', metrics: [['Propagateur', 'Orekit numérique'], ['Comparaison', 'GMAT']] },
  2: { inputs: 'Éphémérides M1, modèles 3D', outputs: 'Images horodatées et annotations', metrics: [['Rendu', 'Blender'], ['Annotations', 'Boîtes englobantes']] },
  3: {
    inputs: 'Mesures radar bruitées (distance, angles, vitesse radiale)', outputs: 'État 6D + covariance 6×6 horodatés (contrat OrbitalState)',
    metrics: [['Filtre visé', 'UKF ou EKF'], ['RMSE mesuré / filtré', 'En attente'], ['Cohérence NEES / NIS', 'En attente'], ['Covariance', 'Symétrique, semi-définie positive']],
    note: 'La covariance produite ici sert aussi à calculer les Pc de référence qui étiquettent l’apprentissage du module 8.',
  },
  4: { inputs: 'Images optiques M2', outputs: 'Détections (boîtes, confiance)', metrics: [['Modèle', 'YOLOv8'], ['mAP@0,5', 'En attente'], ['Rappel petits objets', 'En attente']] },
  5: {
    inputs: 'Séries de 7 CDM (12 caractéristiques par message) et états du filtre M3', outputs: 'Vecteur temporel de la rencontre',
    metrics: [['Architecture', 'LSTM 2 × 64'], ['Séquence', 'T = 7 CDM (jusqu’à 14)'], ['Déséquilibre', '5 % d’événements à risque dans le dataset M1']],
  },
  6: { inputs: 'Recadrages des détections M4', outputs: 'Carte 7 × 7, soit 49 vecteurs de dimension 128', metrics: [['Réseau', 'ResNet-50'], ['Sortie', '49 × 128'], ['Données', 'SPEED+, images M2']] },
  7: { inputs: 'Caractéristiques radar (M5) et optiques (M6) synchronisées', outputs: 'Représentation commune de la rencontre', metrics: [['Mécanisme', 'Attention croisée bidirectionnelle, 4 têtes'], ['Synchronisation', 'Interpolation au même instant'], ['Ablation radar seul / fusion', 'En attente']] },
  8: { inputs: 'Représentation fusionnée', outputs: 'Pc estimée', metrics: [['Modèle', 'MLP, Focal Loss'], ['Calibration', 'Fiabilité, Brier'], ['Référence', 'Pc analytique (Foster / Chan)']], note: 'Un score de réseau n’est pas une probabilité physique tant qu’il n’est pas calibré sur des scénarios indépendants.' },
  9: { inputs: 'État, covariance, Pc, contraintes de Δv', outputs: 'Manœuvre recommandée (instant, direction, Δv)', metrics: [['Algorithme', 'PPO (Stable-Baselines3)'], ['Environnement', 'ColAvGym + Orekit'], ['Risques secondaires', 'À vérifier']] },
  10: { inputs: 'Flux d’états et d’événements', outputs: 'Scène immersive pour l’opérateur', metrics: [['Moteur', 'Unreal Engine 5.4'], ['Globe', 'Cesium'], ['Casque', 'OpenXR, Meta Quest 3']] },
  11: { inputs: 'Événements de l’API de mission', outputs: 'Diffusion temps réel vers le web et la VR', metrics: [['Transport', 'WebSocket, JSON toutes les 500 ms'], ['Implémentation', 'asyncio + websockets'], ['État', 'Ébauche active dans FastAPI']] },
};

export function PipelinePage() {
  const { data } = useMission();
  const [active, setActive] = useState(3);
  if (!data) return <OrbitLoader label="Chargement de la chaîne" />;
  const byId = (id: number) => data.modules.find((m) => m.id === id)!;
  const mod = byId(active);
  const spec = SPEC[active];

  return (
    <>
      <PageHeader title="Chaîne radar–optique" lead="Des données simulées jusqu’à la décision : deux branches de perception fusionnées avant la prédiction du risque. Cliquez sur un module pour voir son contrat." />
      <Panel className="flow-panel">
        <div className="flow" role="list">
          <div className="flow-col">
            <FlowNode m={byId(1)} active={active} onPick={setActive} />
            <FlowNode m={byId(2)} active={active} onPick={setActive} />
          </div>
          <div className="flow-col">
            <div className="flow-pair">
              <FlowNode m={byId(3)} active={active} onPick={setActive} lane="Radar" />
              <FlowNode m={byId(5)} active={active} onPick={setActive} />
            </div>
            <div className="flow-pair">
              <FlowNode m={byId(4)} active={active} onPick={setActive} lane="Optique" />
              <FlowNode m={byId(6)} active={active} onPick={setActive} />
            </div>
          </div>
          <div className="flow-col flow-center">
            <FlowNode m={byId(7)} active={active} onPick={setActive} />
            <FlowNode m={byId(8)} active={active} onPick={setActive} />
          </div>
          <div className="flow-col flow-center">
            <FlowNode m={byId(9)} active={active} onPick={setActive} />
          </div>
          <div className="flow-col">
            <FlowNode m={byId(11)} active={active} onPick={setActive} />
            <FlowNode m={byId(10)} active={active} onPick={setActive} />
          </div>
        </div>
      </Panel>

      <div className="grid-2 mt">
        <Panel title={<><span className="mono faint">M{mod.id}</span> {mod.name}</>} subtitle={mod.tools} action={<Chip tone={STATUS[mod.status][1]}>{STATUS[mod.status][0]}</Chip>}>
          <p className="module-summary">{mod.summary}</p>
          <KV rows={[['Entrées', spec.inputs], ['Sorties', spec.outputs]]} />
          {spec.note ? <p className="notice info mt-sm">{spec.note}</p> : null}
        </Panel>
        {mod.connected && mod.metrics?.length ? (
          <Panel title="Résultats mesurés" subtitle="Valeurs produites par le module réel et transmises à l’API.">
            <KV rows={mod.metrics} />
          </Panel>
        ) : (
          <Panel title="Validation prévue" subtitle="Les valeurs s’afficheront ici quand le module sera raccordé à l’API.">
            <KV rows={spec.metrics} />
          </Panel>
        )}
      </div>
      {active === 2 || active === 4 ? <div className="mt"><DetectionBench /></div> : null}
    </>
  );
}

function FlowNode({ m, active, onPick, lane }: { m: PipelineModule; active: number; onPick: (id: number) => void; lane?: string }) {
  return (
    <button role="listitem" className={`flow-node status-${m.status} ${active === m.id ? 'is-active' : ''}`} onClick={() => onPick(m.id)}>
      {lane ? <span className="flow-lane">{lane}</span> : null}
      <span className="flow-id mono">M{m.id}</span>
      <span className="flow-name">{m.name}</span>
      <span className={`flow-status ${STATUS[m.status][1]}`}>{STATUS[m.status][0]}</span>
    </button>
  );
}
