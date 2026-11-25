import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMission } from '../state/mission';
import { errorMessage, useSession, useUser } from '../state/session';
import { CAN, ROLES } from '../lib/roles';
import { dateTime, meters, pcText, fr } from '../lib/format';
import type { ManeuverResult, ManeuverWorkflow, MissionData, Role } from '../types';
import { DataTable, Empty, OrbitLoader, PageHeader, Panel, Spinner, WorkflowChip } from '../components/ui';
import { useBusy } from './parts';

const STEPS: { state: ManeuverWorkflow; label: string; role: Role }[] = [
  { state: 'simulated', label: 'Simuler', role: 'engineer' },
  { state: 'submitted', label: 'Soumettre', role: 'engineer' },
  { state: 'approved', label: 'Décider', role: 'director' },
  { state: 'executed', label: 'Exécuter', role: 'operator' },
];

const LEAD: Partial<Record<Role, string>> = {
  engineer: 'Simulez un évitement, comparez le risque avant et après, puis soumettez la meilleure option à la direction.',
  director: 'Arbitrez les manœuvres soumises : approuvez-les pour exécution ou rejetez-les avec un motif.',
  operator: 'Exécutez les manœuvres approuvées. L’exécution est simulée et ne commande aucun satellite.',
};

export function ManeuversPage() {
  const user = useUser();
  const { data } = useMission();
  const [params, setParams] = useSearchParams();
  const focusId = params.get('focus');
  const [filter, setFilter] = useState<'all' | ManeuverWorkflow>('all');

  if (!data) return <OrbitLoader label="Chargement des manœuvres" />;
  const items = data.maneuvers.filter((m) => filter === 'all' || m.workflow === filter);
  const focused = data.maneuvers.find((m) => m.id === focusId) ?? defaultFocus(data, user.role);
  const select = (id: string) => setParams((p) => { p.set('focus', id); return p; }, { replace: true });

  return (
    <>
      <PageHeader title="Manœuvres d’évitement" lead={LEAD[user.role]} />
      <ol className="stepper" aria-label="Circuit de décision">
        {STEPS.map((s, i) => (
          <li key={s.state} className={s.role === user.role ? 'is-mine' : ''}>
            <span className="stepper-n">{i + 1}</span>
            <span><strong>{s.label}</strong><small>{ROLES[s.role].label}</small></span>
          </li>
        ))}
      </ol>

      {CAN.simulate(user.role) ? <Simulator data={data} onCreated={select} preset={params.get('conjunction')} /> : null}

      <div className="maneuver-layout mt">
        <Panel title="Scénarios" flush action={
          <select className="select select-sm" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Filtrer par état">
            <option value="all">Tous les états</option>
            <option value="simulated">Simulées</option>
            <option value="submitted">En attente de décision</option>
            <option value="approved">Approuvées</option>
            <option value="executed">Exécutées</option>
            <option value="rejected">Rejetées</option>
          </select>
        }>
          {items.length ? (
            <ul className="scenario-list">
              {items.map((m) => (
                <li key={m.id}>
                  <button className={`scenario ${focused?.id === m.id ? 'is-focused' : ''}`} onClick={() => select(m.id)}>
                    <span className="scenario-top"><strong>{m.satellite_id}</strong><WorkflowChip state={m.workflow} /></span>
                    <span className="small muted">{m.conjunction_id}, Δv {fr(m.delta_v_mps, 2)} m/s</span>
                    <span className="xs faint">{m.created_by}, {dateTime(m.generated_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="Aucun scénario">
              {CAN.simulate(user.role) ? 'Lancez une première simulation ci-dessus.' : 'Les scénarios simulés par la dynamique du vol apparaîtront ici.'}
            </Empty>
          )}
        </Panel>
        {focused ? <ManeuverDetail m={focused} /> : <Panel><Empty title="Sélectionnez un scénario">Son détail et les actions possibles s’affichent ici.</Empty></Panel>}
      </div>
    </>
  );
}

function defaultFocus(data: MissionData, role: Role) {
  const wanted: Partial<Record<Role, ManeuverWorkflow>> = { director: 'submitted', operator: 'approved', engineer: 'simulated' };
  return data.maneuvers.find((m) => m.workflow === wanted[role]) ?? data.maneuvers[0];
}

// --------------------------------------------------------------------------- simulateur (ingénieur)
function Simulator({ data, preset, onCreated }: { data: MissionData; preset: string | null; onCreated: (id: string) => void }) {
  const { backend } = useSession();
  const { refresh, toast } = useMission();
  const candidates = useMemo(() => data.conjunctions.filter((c) => c.status !== 'mitigated')
    .sort((a, b) => Number(b.status === 'escalated') - Number(a.status === 'escalated') || b.pc - a.pc), [data.conjunctions]);
  const [conj, setConj] = useState(preset && candidates.some((c) => c.id === preset) ? preset : candidates[0]?.id ?? '');
  const selected = candidates.find((c) => c.id === conj);
  const sats = data.objects.filter((o) => o.kind === 'satellite' && (o.id === selected?.primary_id || o.id === selected?.secondary_id));
  const [sat, setSat] = useState(sats[0]?.id ?? '');
  const [delay, setDelay] = useState(35);
  const [dv, setDv] = useState(0.25);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (!sats.some((s) => s.id === sat)) setSat(sats[0]?.id ?? ''); }, [conj]); // eslint-disable-line react-hooks/exhaustive-deps

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selected || !sat) { setError('Choisissez une conjonction et un satellite manœuvrable.'); return; }
    setBusy(true);
    setError(null);
    try {
      const result = await backend!.simulate({ conjunction_id: conj, satellite_id: sat, delay_minutes: delay, max_delta_v_mps: dv });
      await refresh();
      onCreated(result.id);
      toast('Scénario simulé. Vérifiez le résultat puis soumettez-le.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!candidates.length) return <Panel title="Nouvelle simulation"><Empty title="Aucune conjonction ouverte">Toutes les approches ont été traitées.</Empty></Panel>;
  return (
    <Panel title="Nouvelle simulation" subtitle="Le moteur PPO / Orekit n’est pas encore raccordé : le résultat est scénarisé.">
      <form className="sim-form" onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="sim-conj">Conjonction</label>
          <select id="sim-conj" className="select" value={conj} onChange={(e) => setConj(e.target.value)}>
            {candidates.map((c) => <option key={c.id} value={c.id}>{c.id}, {c.primary_id} / {c.secondary_id}{c.status === 'escalated' ? ' (transmise)' : ''}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="sim-sat">Satellite à manœuvrer</label>
          <select id="sim-sat" className="select" value={sat} onChange={(e) => setSat(e.target.value)} disabled={!sats.length}>
            {sats.length ? sats.map((s) => <option key={s.id} value={s.id}>{s.id}, {s.name}</option>) : <option>Aucun objet manœuvrable</option>}
          </select>
        </div>
        <div className="field">
          <label htmlFor="sim-delay">Délai avant poussée <output className="field-value">{delay} min</output></label>
          <input id="sim-delay" className="range" type="range" min={1} max={120} value={delay} onChange={(e) => setDelay(Number(e.target.value))} />
        </div>
        <div className="field">
          <label htmlFor="sim-dv">Δv maximal <output className="field-value">{fr(dv, 2)} m/s</output></label>
          <input id="sim-dv" className="range" type="range" min={0.01} max={2} step={0.01} value={dv} onChange={(e) => setDv(Number(e.target.value))} />
        </div>
        {error ? <p className="notice error sim-wide" role="alert">{error}</p> : null}
        <div className="sim-wide sim-actions">
          {selected ? <span className="small muted">Pc actuelle {pcText(selected.pc)}, passage à {meters(selected.miss_distance_m)}</span> : <span />}
          <button className="btn btn-primary" type="submit" disabled={busy || !sats.length}>{busy ? <><Spinner /> Simulation en cours</> : 'Simuler la manœuvre'}</button>
        </div>
      </form>
    </Panel>
  );
}

// --------------------------------------------------------------------------- détail + actions selon le rôle
function ManeuverDetail({ m }: { m: ManeuverResult }) {
  const user = useUser();
  const { backend } = useSession();
  const { run } = useMission();
  const { busy, wrap } = useBusy();
  const [comment, setComment] = useState('');
  const gain = Math.log10(m.before_pc / Math.max(m.after_pc, 1e-12));

  return (
    <Panel title={<>{m.satellite_id} <span className="faint">pour</span> <Link className="link" to={`/conjunctions/${m.conjunction_id}`}>{m.conjunction_id}</Link></>}
      subtitle={`Simulée par ${m.created_by}, ${dateTime(m.generated_at)}`} action={<WorkflowChip state={m.workflow} />}>
      <div className="compare">
        <div><span className="small muted">Probabilité de collision</span><strong>{pcText(m.before_pc)}</strong><span className="compare-arrow" aria-hidden="true" /><strong className="tone-ok">{pcText(m.after_pc)}</strong></div>
        <div><span className="small muted">Distance de passage</span><strong>{meters(m.before_miss_distance_m)}</strong><span className="compare-arrow" aria-hidden="true" /><strong className="tone-ok">{meters(m.after_miss_distance_m)}</strong></div>
        <div><span className="small muted">Coût</span><strong>Δv {fr(m.delta_v_mps, 2)} m/s</strong><span className="xs faint">Poussée à T + {m.delay_minutes} min</span></div>
      </div>
      <p className="small muted gain">Probabilité réduite d’environ {fr(gain, 1).replace('.', ',')} ordres de grandeur. {m.warning}</p>

      <h3 className="mt-sm">Historique</h3>
      <ol className="history">
        {m.history.map((h, i) => (
          <li key={i}>
            <span className="audit-dot" style={{ background: ROLES[h.role].hue }} />
            <div><p><strong>{h.action}</strong>, {h.actor}</p><p className="xs faint">{dateTime(h.at)}{h.comment ? `, « ${h.comment} »` : ''}</p></div>
          </li>
        ))}
      </ol>

      <div className="detail-actions">
        {CAN.submit(user.role) && m.workflow === 'simulated' ? (
          <button className="btn btn-primary" disabled={busy === 'submit'} onClick={() => wrap('submit', () => run(() => backend!.submit(m.id), 'Manœuvre soumise à la direction'))}>
            {busy === 'submit' ? <Spinner /> : null} Soumettre à la direction
          </button>
        ) : null}
        {CAN.decide(user.role) && m.workflow === 'submitted' ? (
          <div className="decision">
            <div className="field">
              <label htmlFor="decision-comment">Motif de la décision (facultatif pour une approbation)</label>
              <textarea id="decision-comment" className="textarea" value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} placeholder="Ex. Coût en Δv acceptable, fenêtre de poussée compatible." />
            </div>
            <div className="decision-buttons">
              <button className="btn btn-danger" disabled={busy !== null || !comment.trim()} title={comment.trim() ? '' : 'Un motif est requis pour rejeter'}
                onClick={() => wrap('reject', () => run(() => backend!.decide(m.id, false, comment.trim()), 'Manœuvre rejetée'))}>Rejeter</button>
              <button className="btn btn-primary" disabled={busy !== null}
                onClick={() => wrap('approve', () => run(() => backend!.decide(m.id, true, comment.trim()), 'Manœuvre approuvée'))}>
                {busy === 'approve' ? <Spinner /> : null} Approuver
              </button>
            </div>
          </div>
        ) : null}
        {CAN.execute(user.role) && m.workflow === 'approved' ? (
          <button className="btn btn-primary" disabled={busy === 'exec'} onClick={() => wrap('exec', () => run(() => backend!.execute(m.id), 'Manœuvre exécutée en simulation'))}>
            {busy === 'exec' ? <Spinner /> : null} Exécuter la manœuvre
          </button>
        ) : null}
        {nextHint(m.workflow, user.role)}
      </div>
    </Panel>
  );
}

function nextHint(state: ManeuverWorkflow, role: Role) {
  const owner: Partial<Record<ManeuverWorkflow, Role>> = { simulated: 'engineer', submitted: 'director', approved: 'operator' };
  const who = owner[state];
  if (!who || who === role) return null;
  return <p className="small muted">Prochaine étape : {ROLES[who].label.toLowerCase()}.</p>;
}

export function ManeuverTable({ items }: { items: ManeuverResult[] }) {
  return (
    <DataTable columns={['Conjonction', 'Satellite', 'Δv', 'Pc avant', 'Pc après', 'État']}
      rows={items.map((m) => [m.conjunction_id, m.satellite_id, `${fr(m.delta_v_mps, 2)} m/s`, pcText(m.before_pc), pcText(m.after_pc), <WorkflowChip state={m.workflow} />])}
      empty="Aucune manœuvre." />
  );
}
