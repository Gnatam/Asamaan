import { useEffect, useState } from 'react';
import type { User } from '../types';
import { MODULES } from '../lib/seed';
import { ROLES } from '../lib/roles';
import type { BackendMode } from '../lib/backend';

const STATUS = {
  validated: { text: 'Raccordé', tone: 'tone-ok' },
  demo: { text: 'Simulé', tone: 'tone-dawn' },
  pending: { text: 'Non raccordé', tone: 'tone-muted' },
} as const;

const STEP_MS = 170;

/**
 * Séquence de démarrage après connexion : les onze modules du pipeline
 * se présentent dans l'ordre, avec leur état réel d'intégration.
 */
export function BootSequence({ user, mode, ready, onDone }: { user: User; mode: BackendMode; ready: boolean; onDone: () => void }) {
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const total = MODULES.length + 1;
  const [shown, setShown] = useState(reduced ? total : 0);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (shown >= total) return;
    const t = setTimeout(() => setShown((n) => n + 1), STEP_MS);
    return () => clearTimeout(t);
  }, [shown, total]);

  const complete = shown >= total && ready;
  useEffect(() => {
    if (!complete) return;
    const a = setTimeout(() => setLeaving(true), reduced ? 0 : 500);
    const b = setTimeout(onDone, reduced ? 50 : 1050);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [complete, onDone, reduced]);

  const progress = Math.min(shown / total, ready ? 1 : 0.92);
  const role = ROLES[user.role];

  return (
    <div className={`boot ${leaving ? 'is-leaving' : ''}`} role="status" aria-live="polite">
      <div className="boot-inner">
        <div className="boot-ring" style={{ ['--p' as string]: progress }}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="54" className="boot-track" />
            <circle cx="60" cy="60" r="54" className="boot-arc" pathLength={1} />
          </svg>
          <span className="boot-percent">{Math.round(progress * 100)} %</span>
        </div>
        <div className="boot-text">
          <p className="boot-hello">Bonjour {user.name.split(' ')[0]}</p>
          <p className="boot-role" style={{ color: role.hue }}>{role.label}</p>
          <ol className="boot-steps">
            {MODULES.map((m, i) => (
              <li key={m.id} className={i < shown ? 'is-on' : ''}>
                <span className="boot-index">M{m.id}</span>
                <span className="boot-name">{m.name}</span>
                <span className={`boot-state ${STATUS[m.status].tone}`}>{STATUS[m.status].text}</span>
              </li>
            ))}
            <li className={shown >= total ? 'is-on' : ''}>
              <span className="boot-index">◦</span>
              <span className="boot-name">{mode === 'api' ? 'Liaison avec l’API de mission' : 'Scénario local (API injoignable)'}</span>
              <span className={`boot-state ${ready ? 'tone-ok' : 'tone-muted'}`}>{ready ? 'Prêt' : 'Chargement'}</span>
            </li>
          </ol>
        </div>
      </div>
      <button className="btn btn-ghost btn-sm boot-skip" onClick={onDone} disabled={!ready}>Passer</button>
    </div>
  );
}
