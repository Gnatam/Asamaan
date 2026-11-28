import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMission } from '../state/mission';
import { DataTable, Empty, KV, OrbitLoader, PageHeader, Panel, RiskChip } from '../components/ui';
import { dateTime, pcText, tcaText, fr } from '../lib/format';
import { conjStatusChip } from './parts';

export function ObjectsPage() {
  const { data } = useMission();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<'all' | 'satellite' | 'debris'>('all');
  const objects = useMemo(() => (data?.objects ?? []).filter((o) =>
    (kind === 'all' || o.kind === kind) && `${o.id} ${o.name}`.toLowerCase().includes(query.toLowerCase())), [data, query, kind]);
  if (!data) return <OrbitLoader label="Chargement du catalogue" />;

  return (
    <>
      <PageHeader title="Catalogue des objets suivis" lead="États orbitaux du scénario. Les objets d’origine « Modules M1 et M3 » viennent des trajectoires Orekit et du filtre de Kalman ; les autres sont fictifs." />
      <div className="toolbar">
        <div className="toolbar-group">
          <label className="sr-only" htmlFor="q">Rechercher</label>
          <input id="q" className="input" placeholder="Identifiant ou nom" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="segmented" role="group" aria-label="Type d’objet">
            {([['all', 'Tous'], ['satellite', 'Satellites'], ['debris', 'Débris']] as const).map(([k, l]) => (
              <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>
            ))}
          </div>
        </div>
        <span className="small muted">{objects.length} objet(s)</span>
      </div>
      <Panel flush>
        <DataTable
          columns={['Identifiant', 'Nom', 'Type', 'Altitude', 'Inclinaison', 'Vitesse', 'Statut', 'Origine']}
          align={['left', 'left', 'left', 'num', 'num', 'num', 'left', 'left']}
          onRowClick={(i) => navigate(`/objects/${objects[i].id}`)}
          rows={objects.map((o) => [
            <span className="mono">{o.id}</span>, o.name,
            <span className={o.kind === 'debris' ? 'risk-critical' : 'tone-cyan'}>{o.kind === 'debris' ? 'Débris' : 'Satellite'}</span>,
            `${fr(o.altitude_km, 1)} km`, `${fr(o.inclination_deg, 1)}°`, `${fr(o.velocity_kms, 2)} km/s`,
            <span className="muted">{o.status}</span>,
            o.source === 'modules' ? <span className="tone-ok">Modules M1 et M3</span> : <span className="muted">Démonstration</span>,
          ])}
        />
      </Panel>
    </>
  );
}

export function ObjectDetail() {
  const { id } = useParams();
  const { data } = useMission();
  if (!data) return <OrbitLoader />;
  const o = data.objects.find((x) => x.id === id);
  if (!o) return <Empty title="Objet introuvable" action={<Link className="btn" to="/objects">Revenir au catalogue</Link>}>Aucun objet ne porte l’identifiant {id} dans ce scénario.</Empty>;
  const cov = o.state.covariance_6x6;
  const related = data.conjunctions.filter((c) => c.primary_id === o.id || c.secondary_id === o.id);
  const sig = ['x', 'y', 'z'].map((axis, i) => [`σ position ${axis}`, `${fr(Math.sqrt(cov[i][i]), 0)} m`] as [string, string]);
  const sigv = ['vx', 'vy', 'vz'].map((axis, i) => [`σ vitesse ${axis}`, `${fr(Math.sqrt(cov[i + 3][i + 3]), 2)} m/s`] as [string, string]);

  return (
    <>
      <PageHeader title={<><span className="mono title-id">{o.id}</span> {o.name}</>}
        lead={o.kind === 'debris' ? 'Débris non manœuvrable, suivi passif.' : 'Satellite manœuvrable du scénario.'}
        actions={<Link className="btn btn-ghost" to="/objects">Retour au catalogue</Link>} />
      <div className="grid-2">
        <Panel title="État orbital" subtitle={`Référentiel ${o.state.frame}, ${dateTime(o.state.timestamp)}`}>
          <KV rows={[
            ['Altitude', `${fr(o.altitude_km, 1)} km`],
            ['Inclinaison', `${fr(o.inclination_deg, 1)}°`],
            ['Vitesse orbitale', `${fr(o.velocity_kms, 2)} km/s`],
            ['Position (m)', <span className="mono">{o.state.position_m.map((v) => fr(v, 0)).join(' ; ')}</span>],
            ['Vitesse (m/s)', <span className="mono">{o.state.velocity_mps.map((v) => fr(v, 1)).join(' ; ')}</span>],
          ]} />
        </Panel>
        <Panel title="Incertitude d’état" subtitle={o.source === 'modules'
          ? 'Racine de la diagonale de la covariance 6×6 estimée par le filtre de Kalman (M3) sur la trajectoire Orekit (M1).'
          : 'Racine de la diagonale de la covariance 6×6. Valeurs de démonstration.'}>
          <div className="cov-grid">
            <KV rows={sig} />
            <KV rows={sigv} />
          </div>
        </Panel>
      </div>
      <Panel title="Conjonctions impliquant cet objet" className="mt" flush>
        <DataTable columns={['Référence', 'Autre objet', 'TCA dans', 'Pc', 'Risque', 'Statut']}
          rows={related.map((c) => [
            <Link className="link mono" to={`/conjunctions/${c.id}`}>{c.id}</Link>,
            c.primary_id === o.id ? c.secondary_id : c.primary_id, tcaText(c.tca), pcText(c.pc), <RiskChip level={c.risk_level} />, conjStatusChip(c),
          ])}
          empty="Aucune conjonction dans la fenêtre de surveillance." />
      </Panel>
    </>
  );
}
