import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMission } from '../state/mission';
import { KV, OrbitLoader, OrbitalGlobe, RiskChip } from '../components/ui';
import { pcText, fr } from '../lib/format';
import { conjStatusChip } from './parts';

export function OrbitPage() {
  const { data } = useMission();
  const [selected, setSelected] = useState<string | null>('SAT-001');
  const [query, setQuery] = useState('');
  const objects = useMemo(() => data?.objects ?? [], [data]);
  if (!data) return <OrbitLoader label="Chargement de la vue orbitale" />;

  const list = objects.filter((o) => `${o.id} ${o.name}`.toLowerCase().includes(query.toLowerCase()));
  const obj = objects.find((o) => o.id === selected);
  const related = data.conjunctions.filter((c) => c.primary_id === selected || c.secondary_id === selected);

  return (
    <div className="orbit-page">
      <div className="orbit-stage">
        <OrbitalGlobe objects={data.objects} conjunctions={data.conjunctions} selectedId={selected} onSelect={setSelected} />
        <div className="globe-legend">
          <span><i className="dot sat" /> Satellite</span>
          <span><i className="dot deb" /> Débris</span>
          <span className="faint">Glisser pour tourner, molette pour zoomer. Altitudes ×4.</span>
        </div>
      </div>

      <aside className="orbit-side panel">
        <div className="panel-body">
          <label className="sr-only" htmlFor="orbit-search">Rechercher un objet</label>
          <input id="orbit-search" className="input" placeholder="Rechercher un objet" value={query} onChange={(e) => setQuery(e.target.value)} />
          <ul className="object-list">
            {list.map((o) => (
              <li key={o.id}>
                <button className={`object-row ${o.id === selected ? 'is-selected' : ''}`} onClick={() => setSelected(o.id)}>
                  <i className={`dot ${o.kind === 'debris' ? 'deb' : 'sat'}`} />
                  <span className="mono">{o.id}</span>
                  <span className="object-name">{o.name}</span>
                  <span className="faint xs">{Math.round(o.altitude_km)} km</span>
                </button>
              </li>
            ))}
          </ul>
          {obj ? (
            <div className="orbit-detail">
              <h2>{obj.name}</h2>
              <KV rows={[
                ['Type', obj.kind === 'debris' ? 'Débris, non manœuvrable' : 'Satellite manœuvrable'],
                ['Altitude', `${fr(obj.altitude_km, 1)} km`],
                ['Inclinaison', `${fr(obj.inclination_deg, 1)}°`],
                ['Vitesse', `${fr(obj.velocity_kms, 2)} km/s`],
              ]} />
              {related.map((c) => (
                <Link key={c.id} to={`/conjunctions/${c.id}`} className="related-conj">
                  {c.status === 'mitigated' ? conjStatusChip(c) : <RiskChip level={c.risk_level} />}
                  <span>{c.primary_id === obj.id ? c.secondary_id : c.primary_id}, Pc {pcText(c.pc)}</span>
                </Link>
              ))}
              <Link className="btn btn-block" to={`/objects/${obj.id}`}>Ouvrir la fiche orbitale</Link>
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
