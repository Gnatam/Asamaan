import { lazy, Suspense, type ReactNode } from 'react';
import type { ManeuverWorkflow, RiskLevel } from '../types';
import { RISK_LABEL, WORKFLOW_LABEL } from '../lib/format';
import type { Globe3DProps } from './Globe3D';

export function Panel({ title, subtitle, action, children, className = '', flush = false }: {
  title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean;
}) {
  return (
    <section className={`panel ${className}`}>
      {title ? (
        <header className="panel-head">
          <div><h2>{title}</h2>{subtitle ? <p>{subtitle}</p> : null}</div>
          {action}
        </header>
      ) : null}
      <div className={flush ? 'panel-flush' : 'panel-body'}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, lead, actions }: { title: ReactNode; lead?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {lead ? <p className="page-lead">{lead}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}

export function RiskChip({ level }: { level: RiskLevel }) {
  return <span className={`chip risk-${level}`}>{RISK_LABEL[level]}</span>;
}

const WORKFLOW_TONE: Record<ManeuverWorkflow, string> = {
  simulated: 'tone-muted', submitted: 'tone-dawn', approved: 'tone-cyan', rejected: 'risk-critical', executed: 'tone-ok',
};
export function WorkflowChip({ state }: { state: ManeuverWorkflow }) {
  return <span className={`chip ${WORKFLOW_TONE[state]}`}>{WORKFLOW_LABEL[state]}</span>;
}

export function Chip({ tone = 'tone-muted', children, plain = false }: { tone?: string; children: ReactNode; plain?: boolean }) {
  return <span className={`chip ${tone} ${plain ? 'plain' : ''}`}>{children}</span>;
}

export function KV({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <div className="kv">
      {rows.map(([k, v], i) => <div className="kv-row" key={i}><span>{k}</span><strong>{v}</strong></div>)}
    </div>
  );
}

export interface Metric { label: string; value: ReactNode; note?: string; tone?: string }
export function MetricStrip({ items }: { items: Metric[] }) {
  return (
    <div className="metric-strip">
      {items.map((m) => (
        <div className="metric" key={m.label}>
          <div className="metric-label">{m.label}</div>
          <div className={`metric-value ${m.tone ?? ''}`}>{m.value}</div>
          {m.note ? <div className="metric-note">{m.note}</div> : null}
        </div>
      ))}
    </div>
  );
}

export function DataTable({ columns, rows, onRowClick, empty = 'Aucun résultat pour ces critères.', align }: {
  columns: string[]; rows: ReactNode[][]; onRowClick?: (index: number) => void; empty?: string; align?: ('left' | 'num')[];
}) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead><tr>{columns.map((c, i) => <th key={c} className={align?.[i] === 'num' ? 'num' : ''}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.length ? rows.map((row, i) => (
            <tr key={i} className={onRowClick ? 'clickable' : ''} onClick={onRowClick ? () => onRowClick(i) : undefined}>
              {row.map((cell, j) => <td key={j} className={align?.[j] === 'num' ? 'num' : ''}>{cell}</td>)}
            </tr>
          )) : <tr><td colSpan={columns.length}><div className="empty">{empty}</div></td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export function OrbitLoader({ size = 44, label }: { size?: number; label?: string }) {
  return (
    <div className="page-loading" role="status">
      <div className="orbit-loader" style={{ ['--size' as string]: `${size}px` }}><i /></div>
      {label ? <span>{label}</span> : null}
    </div>
  );
}

export function Skeleton({ h = 16, w = '100%', r }: { h?: number; w?: number | string; r?: number }) {
  return <div className="skeleton" style={{ height: h, width: w, borderRadius: r }} aria-hidden="true" />;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><strong>{title}</strong>{children ? <span>{children}</span> : null}{action}</div>;
}

export function Spinner() { return <span className="spinner" aria-hidden="true" />; }

// Globe chargé à la demande : three.js n'alourdit pas l'écran de connexion.
const LazyGlobe = lazy(() => import('./Globe3D'));
export function OrbitalGlobe(props: Globe3DProps) {
  return (
    <Suspense fallback={<div className="globe-host"><OrbitLoader label="Chargement de la vue orbitale" /></div>}>
      <LazyGlobe {...props} />
    </Suspense>
  );
}
