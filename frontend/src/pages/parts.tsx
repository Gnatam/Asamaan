/** Blocs métier réutilisés entre le tableau de bord et les pages dédiées. */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { AuditEntry, Conjunction, ManeuverResult, MissionData, PipelineModule } from '../types';
import { useMission } from '../state/mission';
import { useSession, useUser } from '../state/session';
import { CAN, ROLES } from '../lib/roles';
import { CONJ_STATUS_LABEL, RISK_LABEL, dateTime, pcText, tcaText, fr } from '../lib/format';
import { Chip, Empty, RiskChip, Skeleton, Spinner, WorkflowChip } from '../components/ui';

export function useBusy() {
  const [busy, setBusy] = useState<string | null>(null);
  const wrap = async (key: string, fn: () => Promise<unknown>) => { setBusy(key); try { await fn(); } finally { setBusy(null); } };
  return { busy, wrap };
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return <div className="queue">{Array.from({ length: rows }, (_, i) => <div className="queue-row" key={i}><Skeleton h={14} w="60%" /><Skeleton h={28} w={110} r={10} /></div>)}</div>;
}

// --------------------------------------------------------------------------- opérateur
export function AlertQueue({ data, limit }: { data: MissionData; limit?: number }) {
  const user = useUser();
  const { backend } = useSession();
  const { run } = useMission();
  const { busy, wrap } = useBusy();
  const rows = data.alerts.filter((a) => a.status === 'new').slice(0, limit);
  if (!rows.length) return <Empty title="Aucune alerte en attente">Toutes les alertes ont été prises en charge.</Empty>;
  return (
    <ul className="queue">
      {rows.map((a) => {
        const c = data.conjunctions.find((x) => x.id === a.conjunction_id);
        return (
          <li className="queue-row" key={a.id}>
            <div className="queue-main">
              <RiskChip level={a.severity} />
              <div>
                <Link to={`/conjunctions/${a.conjunction_id}`} className="queue-title">{c ? `${c.primary_id} / ${c.secondary_id}` : a.conjunction_id}</Link>
                <p className="queue-meta">{a.id}{c ? `, TCA dans ${tcaText(c.tca)}` : ''}</p>
              </div>
            </div>
            {CAN.acknowledge(user.role) ? (
              <button className="btn btn-sm" disabled={busy === a.id}
                onClick={() => wrap(a.id, () => run(() => backend!.acknowledge(a.id), `Alerte ${a.id} prise en charge`))}>
                {busy === a.id ? <Spinner /> : null} Prendre en charge
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function ExecuteQueue({ data }: { data: MissionData }) {
  const { backend } = useSession();
  const { run } = useMission();
  const { busy, wrap } = useBusy();
  const rows = data.maneuvers.filter((m) => m.workflow === 'approved');
  if (!rows.length) return <Empty title="Aucune manœuvre à exécuter">Les manœuvres approuvées par la direction apparaîtront ici.</Empty>;
  return (
    <ul className="queue">
      {rows.map((m) => (
        <li className="queue-row" key={m.id}>
          <div className="queue-main">
            <WorkflowChip state={m.workflow} />
            <div>
              <span className="queue-title">{m.satellite_id}, Δv {fr(m.delta_v_mps, 2)} m/s</span>
              <p className="queue-meta">{m.conjunction_id}, déclenchement à T + {m.delay_minutes} min</p>
            </div>
          </div>
          <button className="btn btn-primary btn-sm" disabled={busy === m.id}
            onClick={() => wrap(m.id, () => run(() => backend!.execute(m.id), 'Manœuvre exécutée en simulation'))}>
            {busy === m.id ? <Spinner /> : null} Exécuter
          </button>
        </li>
      ))}
    </ul>
  );
}

// --------------------------------------------------------------------------- analyste
export function QualifyQueue({ data }: { data: MissionData }) {
  const { backend } = useSession();
  const { run } = useMission();
  const { busy, wrap } = useBusy();
  const rows = data.conjunctions.filter((c) => (c.status === 'new' || c.status === 'monitoring') && c.risk_level !== 'low');
  if (!rows.length) return <Empty title="Rien à qualifier">Les conjonctions à risque ont toutes été transmises ou traitées.</Empty>;
  return (
    <ul className="queue">
      {rows.map((c) => (
        <li className="queue-row" key={c.id}>
          <div className="queue-main">
            <RiskChip level={c.risk_level} />
            <div>
              <Link to={`/conjunctions/${c.id}`} className="queue-title">{c.primary_id} / {c.secondary_id}</Link>
              <p className="queue-meta">Pc {pcText(c.pc)}, TCA dans {tcaText(c.tca)}</p>
            </div>
          </div>
          <button className="btn btn-sm" disabled={busy === c.id}
            onClick={() => wrap(c.id, () => run(() => backend!.escalate(c.id), `${c.id} transmise à la dynamique du vol`))}>
            {busy === c.id ? <Spinner /> : null} Transmettre
          </button>
        </li>
      ))}
    </ul>
  );
}

// --------------------------------------------------------------------------- ingénieur
export function EscalatedQueue({ data }: { data: MissionData }) {
  const navigate = useNavigate();
  const rows = data.conjunctions.filter((c) => c.status === 'escalated');
  if (!rows.length) return <Empty title="Aucun cas transmis">Quand l’analyse transmet une conjonction, elle arrive ici.</Empty>;
  return (
    <ul className="queue">
      {rows.map((c) => (
        <li className="queue-row" key={c.id}>
          <div className="queue-main">
            <RiskChip level={c.risk_level} />
            <div>
              <Link to={`/conjunctions/${c.id}`} className="queue-title">{c.primary_id} / {c.secondary_id}</Link>
              <p className="queue-meta">Pc {pcText(c.pc)}, passage à {Math.round(c.miss_distance_m)} m</p>
            </div>
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => navigate(`/maneuvers?conjunction=${c.id}`)}>Préparer une manœuvre</button>
        </li>
      ))}
    </ul>
  );
}

export function ManeuverList({ items, empty }: { items: ManeuverResult[]; empty: string }) {
  if (!items.length) return <Empty title={empty} />;
  return (
    <ul className="queue">
      {items.map((m) => (
        <li className="queue-row" key={m.id}>
          <div className="queue-main">
            <WorkflowChip state={m.workflow} />
            <div>
              <Link to={`/maneuvers?focus=${m.id}`} className="queue-title">{m.satellite_id}, {m.conjunction_id}</Link>
              <p className="queue-meta">Pc {pcText(m.before_pc)} vers {pcText(m.after_pc)}, Δv {fr(m.delta_v_mps, 2)} m/s</p>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

// --------------------------------------------------------------------------- direction
export function FleetRisk({ data }: { data: MissionData }) {
  const levels = ['critical', 'high', 'medium', 'low'] as const;
  const open = data.conjunctions.filter((c) => c.status !== 'mitigated');
  const max = Math.max(1, ...levels.map((l) => open.filter((c) => c.risk_level === l).length));
  return (
    <div className="fleet">
      {levels.map((l) => {
        const n = open.filter((c) => c.risk_level === l).length;
        return (
          <div className="fleet-row" key={l}>
            <span className={`risk-${l}`}>{RISK_LABEL[l]}</span>
            <div className="fleet-bar"><i className={`risk-${l}`} style={{ width: `${(n / max) * 100}%` }} /></div>
            <strong>{n}</strong>
          </div>
        );
      })}
      <p className="small muted fleet-foot">{data.conjunctions.filter((c) => c.status === 'mitigated').length} conjonction(s) traitée(s) par manœuvre.</p>
    </div>
  );
}

// --------------------------------------------------------------------------- administration
const MODULE_STATUS = { validated: ['Raccordé', 'tone-ok'], demo: ['Simulé', 'tone-dawn'], pending: ['Non raccordé', 'tone-muted'] } as const;
export function ModuleList({ modules, compact = false }: { modules: PipelineModule[]; compact?: boolean }) {
  return (
    <ol className={`modules ${compact ? 'is-compact' : ''}`}>
      {modules.map((m) => (
        <li key={m.id}>
          <span className="module-id mono">M{m.id}</span>
          <div className="module-text">
            <strong>{m.name}</strong>
            {compact ? null : <span>{m.summary}</span>}
            <span className="faint xs">{m.tools}</span>
          </div>
          <Chip tone={MODULE_STATUS[m.status][1]}>{MODULE_STATUS[m.status][0]}</Chip>
        </li>
      ))}
    </ol>
  );
}

export function useAudit(enabled: boolean, version: unknown) {
  const { backend } = useSession();
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  useEffect(() => {
    if (!enabled || !backend) return;
    let alive = true;
    backend.audit().then((e) => { if (alive) setEntries(e); }).catch(() => { if (alive) setEntries([]); });
    return () => { alive = false; };
  }, [enabled, backend, version]);
  return entries;
}

export function AuditFeed({ entries, limit }: { entries: AuditEntry[] | null; limit?: number }) {
  if (!entries) return <ListSkeleton rows={4} />;
  if (!entries.length) return <Empty title="Journal vide">Les connexions et décisions seront tracées ici.</Empty>;
  return (
    <ol className="audit">
      {entries.slice(0, limit).map((e) => (
        <li key={`${e.id}-${e.at}`}>
          <span className="audit-dot" style={{ background: ROLES[e.role].hue }} />
          <div>
            <p><strong>{e.action}</strong>, {e.actor}</p>
            <p className="faint xs">{dateTime(e.at)}, {e.target}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function nextApproach(conjunctions: Conjunction[]): Conjunction | undefined {
  return conjunctions
    .filter((c) => c.status !== 'mitigated' && new Date(c.tca).getTime() > Date.now())
    .sort((a, b) => (b.risk_level === 'critical' ? 1 : 0) - (a.risk_level === 'critical' ? 1 : 0) || new Date(a.tca).getTime() - new Date(b.tca).getTime())[0];
}

export function conjStatusChip(c: Conjunction) {
  const tone = { new: 'tone-dawn', monitoring: 'tone-muted', escalated: 'tone-cyan', mitigated: 'tone-ok' }[c.status];
  return <Chip tone={tone}>{CONJ_STATUS_LABEL[c.status]}</Chip>;
}
