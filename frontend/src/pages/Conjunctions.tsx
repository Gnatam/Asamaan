import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMission } from '../state/mission';
import { useSession, useUser } from '../state/session';
import { CAN } from '../lib/roles';
import { dateTime, meters, pcText, tcaText, fr } from '../lib/format';
import type { RiskLevel, SpaceObject } from '../types';
import { DataTable, Empty, KV, MetricStrip, OrbitLoader, PageHeader, Panel, RiskChip, Spinner } from '../components/ui';
import { EncounterPlane, PcTrend, TcaTimeline } from '../components/charts';
import { conjStatusChip, useBusy } from './parts';

export function ConjunctionsPage() {
  const { data } = useMission();
  const navigate = useNavigate();
  const [risk, setRisk] = useState<'all' | RiskLevel>('all');
  if (!data) return <OrbitLoader label="Chargement des conjonctions" />;
  const rows = data.conjunctions.filter((c) => risk === 'all' || c.risk_level === risk).sort((a, b) => b.pc - a.pc);

  return (
    <>
      <PageHeader title="Conjonctions" lead="Rapprochements prédits dans la fenêtre de surveillance, triés par probabilité de collision." />
      <MetricStrip items={[
        { label: 'Dans la fenêtre', value: data.conjunctions.length },
        { label: 'Critiques', value: data.conjunctions.filter((c) => c.risk_level === 'critical' && c.status !== 'mitigated').length, tone: 'risk-critical' },
        { label: 'Transmises', value: data.conjunctions.filter((c) => c.status === 'escalated').length, note: 'À la dynamique du vol' },
        { label: 'Traitées', value: data.conjunctions.filter((c) => c.status === 'mitigated').length, note: 'Par manœuvre exécutée', tone: 'tone-ok' },
      ]} />
      <Panel className="mt" title="Frise des approches"><TcaTimeline conjunctions={data.conjunctions} /></Panel>
      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Filtrer par risque">
          {([['all', 'Tous les niveaux'], ['critical', 'Critique'], ['high', 'Élevé'], ['low', 'Faible']] as const).map(([k, l]) => (
            <button key={k} aria-pressed={risk === k} onClick={() => setRisk(k)}>{l}</button>
          ))}
        </div>
        <span className="small muted">{rows.length} événement(s)</span>
      </div>
      <Panel flush>
        <DataTable
          columns={['Référence', 'Primaire', 'Secondaire', 'TCA dans', 'Distance', 'Pc', 'Risque', 'Statut', 'Origine']}
          align={['left', 'left', 'left', 'num', 'num', 'num', 'left', 'left', 'left']}
          onRowClick={(i) => navigate(`/conjunctions/${rows[i].id}`)}
          rows={rows.map((c) => [
            <span className="mono">{c.id}</span>, c.primary_id, c.secondary_id, tcaText(c.tca), meters(c.miss_distance_m), pcText(c.pc),
            <RiskChip level={c.risk_level} />, conjStatusChip(c),
            c.source === 'demo' ? <span className="muted">Démonstration</span> : <span className="tone-ok">Modules M1 et M3</span>,
          ])}
        />
      </Panel>
    </>
  );
}

export function ConjunctionDetail() {
  const { id } = useParams();
  const user = useUser();
  const { backend } = useSession();
  const { data, run } = useMission();
  const { busy, wrap } = useBusy();
  const navigate = useNavigate();
  if (!data) return <OrbitLoader />;
  const c = data.conjunctions.find((x) => x.id === id);
  if (!c) return <Empty title="Conjonction introuvable" action={<Link className="btn" to="/conjunctions">Revenir à la liste</Link>}>Aucun événement {id} dans ce scénario.</Empty>;
  const primary = data.objects.find((o) => o.id === c.primary_id);
  const secondary = data.objects.find((o) => o.id === c.secondary_id);
  const maneuvers = data.maneuvers.filter((m) => m.conjunction_id === c.id);
  const canPlan = CAN.simulate(user.role) && c.status !== 'mitigated';
  const real = c.source !== 'demo';

  return (
    <>
      <PageHeader
        title={<>{c.primary_id} <span className="faint">et</span> {c.secondary_id}</>}
        lead={<span className="detail-lead"><span className="mono">{c.id}</span> {conjStatusChip(c)} <RiskChip level={c.risk_level} /></span>}
        actions={
          <>
            <Link className="btn btn-ghost" to="/conjunctions">Retour</Link>
            {CAN.escalate(user.role) && (c.status === 'new' || c.status === 'monitoring') ? (
              <button className="btn" disabled={busy === 'esc'} onClick={() => wrap('esc', () => run(() => backend!.escalate(c.id), 'Conjonction transmise à la dynamique du vol'))}>
                {busy === 'esc' ? <Spinner /> : null} Transmettre à la dynamique du vol
              </button>
            ) : null}
            {canPlan ? <button className="btn btn-primary" onClick={() => navigate(`/maneuvers?conjunction=${c.id}`)}>Préparer une manœuvre</button> : null}
          </>
        }
      />
      <MetricStrip items={[
        { label: 'TCA dans', value: tcaText(c.tca), note: dateTime(c.tca) },
        { label: 'Distance de passage', value: meters(c.miss_distance_m), note: 'Au rapprochement maximal' },
        { label: 'Probabilité de collision', value: pcText(c.pc), tone: `risk-${c.risk_level}`, note: real ? 'Pc de référence, covariances du filtre M3' : 'Valeur de démonstration' },
        c.relative_velocity_mps
          ? { label: 'Vitesse relative', value: `${fr(c.relative_velocity_mps / 1000, 2)} km/s`, note: 'Calculée sur les trajectoires Orekit' }
          : { label: 'Vitesse relative', value: primary && secondary ? `${fr(relativeSpeed(primary, secondary), 2)} km/s` : 'Inconnue', note: 'Estimée à partir des plans orbitaux' },
      ]} />
      <div className="grid-2 mt">
        <Panel title="Plan de rencontre"><EncounterPlane conjunction={c} primary={primary} secondary={secondary} /></Panel>
        {real ? (
          <Panel title="Estimation du risque" subtitle="Chaîne réelle : trajectoires Orekit (M1), puis filtre de Kalman (M3).">
            <KV rows={[
              ['Distance estimée par le filtre', meters(c.miss_distance_m)],
              ['Distance réelle (simulation Orekit)', c.true_miss_distance_m != null ? meters(c.true_miss_distance_m) : 'Inconnue'],
              ['Incertitude dans le plan de conjonction', c.sigma_encounter_m ? `σ ${fr(c.sigma_encounter_m[0], 0)} m et ${fr(c.sigma_encounter_m[1], 0)} m` : 'Inconnue'],
              ['Méthode de calcul de la Pc', c.pc_method ?? 'Inconnue'],
              ['Lecture de la série de CDM (module 5)', c.lstm
                ? <span className={c.lstm.flagged ? 'risk-critical' : 'tone-ok'}>{c.lstm.flagged ? 'Dangereuse' : 'Sans danger'}, score {fr(c.lstm.score, 3)} (seuil {fr(c.lstm.threshold, 2)})</span>
                : 'Modèle non disponible'],
            ]} />
            <p className="notice info mt-sm">Le score du module 5 est calculé en direct par l’API ({c.lstm?.model ?? 'LSTM'}). Ce n’est pas une probabilité : il n’est pas calibré.</p>
          </Panel>
        ) : <Panel title="Évolution de la probabilité"><PcTrend conjunction={c} /></Panel>}
      </div>
      {real && c.cdm_history?.length ? (
        <div className="mt">
          <Panel title="Historique des CDM" subtitle="Messages synthétiques produits par le module 1 pour cette rencontre, lus par le LSTM du module 5. Leurs covariances sont génériques (centaines de mètres) : leur Pc diffère de celle du filtre de Kalman.">
            <PcTrend conjunction={c} history={c.cdm_history} />
          </Panel>
        </div>
      ) : null}
      <div className="grid-2 mt">
        <Panel title="Paramètres de l’événement">
          <KV rows={[
            ['Objet primaire', <Link className="link" to={`/objects/${c.primary_id}`}>{primary?.name ?? c.primary_id}</Link>],
            ['Objet secondaire', <Link className="link" to={`/objects/${c.secondary_id}`}>{secondary?.name ?? c.secondary_id}</Link>],
            ['Instant du rapprochement', dateTime(c.tca)],
            ['Origine des données', real ? 'Trajectoires Orekit (module 1)' : 'Scénario de démonstration'],
            ['Covariances', real ? 'Estimées par le filtre de Kalman (module 3)' : 'Diagonales de démonstration'],
          ]} />
        </Panel>
        <Panel title="Manœuvres étudiées" subtitle="Scénarios d’évitement simulés pour cet événement.">
          {maneuvers.length ? (
            <ul className="queue">
              {maneuvers.map((m) => (
                <li className="queue-row" key={m.id}>
                  <div><Link className="queue-title" to={`/maneuvers?focus=${m.id}`}>{m.satellite_id}, Δv {fr(m.delta_v_mps, 2)} m/s</Link><p className="queue-meta">Pc après : {pcText(m.after_pc)}, par {m.created_by}</p></div>
                </li>
              ))}
            </ul>
          ) : <p className="small muted">Aucune manœuvre étudiée pour l’instant.</p>}
        </Panel>
      </div>
    </>
  );
}

/** Vitesse relative au croisement de deux orbites circulaires : 2·v·sin(θ/2), θ = angle entre les plans. */
function relativeSpeed(a: SpaceObject, b: SpaceObject): number {
  const normal = (o: SpaceObject) => {
    const i = (o.inclination_deg * Math.PI) / 180, w = (o.raan_deg * Math.PI) / 180;
    return [Math.sin(i) * Math.sin(w), -Math.sin(i) * Math.cos(w), Math.cos(i)];
  };
  const [n1, n2] = [normal(a), normal(b)];
  const theta = Math.acos(Math.min(1, Math.max(-1, n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2])));
  const v = (a.velocity_kms + b.velocity_kms) / 2;
  return Math.max(2 * v * Math.sin(theta / 2), Math.abs(a.velocity_kms - b.velocity_kms));
}
