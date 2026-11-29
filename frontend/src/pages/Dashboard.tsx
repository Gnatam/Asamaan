import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMission } from '../state/mission';
import { useUser } from '../state/session';
import { ROLES } from '../lib/roles';
import { meters, pcText, tcaText, hoursUntil } from '../lib/format';
import type { MissionData, Role, User } from '../types';
import { OrbitLoader, OrbitalGlobe, Panel, RiskChip } from '../components/ui';
import { TcaTimeline } from '../components/charts';
import {
  AlertQueue, AuditFeed, EscalatedQueue, ExecuteQueue, FleetRisk, ManeuverList, ModuleList, QualifyQueue, nextApproach, useAudit,
} from './parts';

export function Dashboard() {
  const user = useUser();
  const { data, loading, error } = useMission();
  const [selected, setSelected] = useState<string | null>(null);
  const navigate = useNavigate();

  if (loading && !data) return <OrbitLoader label="Chargement de la situation orbitale" />;
  if (!data) return <p className="notice error">{error ?? 'Données indisponibles.'}</p>;

  const next = nextApproach(data.conjunctions);
  const within24 = data.conjunctions.filter((c) => c.status !== 'mitigated' && hoursUntil(c.tca) > 0 && hoursUntil(c.tca) <= 24).length;

  return (
    <div className="dash">
      <section className="dash-hero">
        <div className="dash-intro">
          <p className="dash-role" style={{ color: ROLES[user.role].hue }}>{ROLES[user.role].label}</p>
          <h1 className="dash-title">{greeting()} {user.name.split(' ')[0]}</h1>
          <p className="dash-situation">{situation(data, user.role)}</p>
        </div>

        <div className="dash-globe">
          <OrbitalGlobe objects={data.objects} conjunctions={data.conjunctions} selectedId={selected}
            onSelect={(id) => { setSelected(id); }} />
          <div className="globe-legend">
            <span><i className="dot sat" /> Satellite</span>
            <span><i className="dot deb" /> Débris</span>
            <span><i className="ring" /> Approche critique</span>
            <span className="faint">Altitudes ×4, vue illustrative</span>
          </div>
          {selected ? (
            <button className="globe-pick" onClick={() => navigate(`/objects/${selected}`)}>
              Ouvrir la fiche {selected}
            </button>
          ) : null}
        </div>

        <aside className="dash-side">
          <div className="readouts">
            <Readout label="Objets suivis" value={data.overview.objects_tracked} note="Catalogue du scénario" />
            <Readout label="Approches sous 24 h" value={within24} note="Conjonctions non traitées" />
            <Readout label="Alertes ouvertes" value={data.overview.open_alerts} note={`${data.overview.critical_alerts} critique(s)`} tone={data.overview.critical_alerts ? 'risk-critical' : ''} />
            <Readout label="Décisions en attente" value={data.overview.pending_decisions} note="Manœuvres soumises à la direction" tone={data.overview.pending_decisions ? 'tone-dawn' : ''} />
          </div>
          {next ? (
            <Link to={`/conjunctions/${next.id}`} className={`next-approach risk-border-${next.risk_level}`}>
              <span className="small muted">Prochaine approche à surveiller</span>
              <span className="next-time">{tcaText(next.tca)}</span>
              <span className="next-pair">{next.primary_id} / {next.secondary_id}</span>
              <span className="next-meta"><RiskChip level={next.risk_level} /> Pc {pcText(next.pc)}, {meters(next.miss_distance_m)}</span>
            </Link>
          ) : null}
        </aside>
      </section>

      <Panel title="Approches des prochaines 24 heures" subtitle="Chaque trait est placé à son instant de rapprochement maximal. Plus il est haut, plus la probabilité de collision est forte.">
        <TcaTimeline conjunctions={data.conjunctions} />
      </Panel>

      <RolePanels role={user.role} data={data} user={user} />
    </div>
  );
}

function Readout({ label, value, note, tone = '' }: { label: string; value: ReactNode; note?: string; tone?: string }) {
  return (
    <div className="readout">
      <span className="readout-label">{label}</span>
      <span className={`readout-value ${tone}`}>{value}</span>
      {note ? <span className="readout-note">{note}</span> : null}
    </div>
  );
}

function RolePanels({ role, data, user }: { role: Role; data: MissionData; user: User }) {
  const audit = useAudit(role === 'admin' || role === 'director', data.overview.updated_at);
  switch (role) {
    case 'operator':
      return (
        <div className="grid-2">
          <Panel title="Alertes à prendre en charge" action={<Link className="link small" to="/alerts">Toutes les alertes</Link>}><AlertQueue data={data} limit={5} /></Panel>
          <Panel title="Manœuvres approuvées à exécuter" subtitle="Exécution simulée, aucune commande réelle."><ExecuteQueue data={data} /></Panel>
        </div>
      );
    case 'analyst':
      return (
        <div className="grid-2">
          <Panel title="Conjonctions à qualifier" subtitle="Transmettez les cas à risque à la dynamique du vol."><QualifyQueue data={data} /></Panel>
          <Panel title="Chaîne de perception" action={<Link className="link small" to="/pipeline">Ouvrir la chaîne</Link>}><ModuleList modules={data.modules.filter((m) => m.id >= 3 && m.id <= 8)} compact /></Panel>
        </div>
      );
    case 'engineer':
      return (
        <div className="grid-2">
          <Panel title="Cas transmis par l’analyse"><EscalatedQueue data={data} /></Panel>
          <Panel title="Mes manœuvres" action={<Link className="link small" to="/maneuvers">Atelier de manœuvre</Link>}>
            <ManeuverList items={data.maneuvers.filter((m) => m.created_by === user.name).slice(0, 5)} empty="Aucune manœuvre simulée pour l’instant" />
          </Panel>
        </div>
      );
    case 'director':
      return (
        <div className="grid-3">
          <Panel title="Décisions en attente" action={<Link className="link small" to="/maneuvers">Arbitrer</Link>} className="span-2">
            <ManeuverList items={data.maneuvers.filter((m) => m.workflow === 'submitted')} empty="Aucune manœuvre soumise" />
          </Panel>
          <Panel title="Risque de la flotte"><FleetRisk data={data} /></Panel>
          <Panel title="Activité récente" className="span-3"><AuditFeed entries={audit} limit={6} /></Panel>
        </div>
      );
    case 'admin':
      return (
        <div className="grid-2">
          <Panel title="Modules du pipeline" action={<Link className="link small" to="/admin">Administration</Link>}><ModuleList modules={data.modules} compact /></Panel>
          <Panel title="Activité récente"><AuditFeed entries={audit} limit={8} /></Panel>
        </div>
      );
  }
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 || h >= 18 ? 'Bonsoir' : 'Bonjour';
}

function situation(data: MissionData, role: Role): string {
  const crit = data.conjunctions.filter((c) => c.risk_level === 'critical' && c.status !== 'mitigated');
  const head = crit.length
    ? `${crit.length} approche critique, la plus proche dans ${tcaText(crit.sort((a, b) => a.tca.localeCompare(b.tca))[0].tca)}.`
    : 'Aucune approche critique en cours.';
  const tail: Record<Role, string> = {
    operator: `${data.alerts.filter((a) => a.status === 'new').length} alerte(s) attendent une prise en charge.`,
    analyst: `${data.conjunctions.filter((c) => c.status === 'new' || c.status === 'monitoring').length} conjonction(s) à qualifier.`,
    engineer: `${data.conjunctions.filter((c) => c.status === 'escalated').length} cas transmis par l’analyse.`,
    director: `${data.overview.pending_decisions} manœuvre(s) attendent votre décision.`,
    admin: `${data.modules.filter((m) => m.status === 'validated').length} modules raccordés sur ${data.modules.length}.`,
  };
  return `${head} ${tail[role]}`;
}
