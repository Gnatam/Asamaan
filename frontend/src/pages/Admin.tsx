import { useEffect, useState } from 'react';
import { Check, Minus } from 'lucide-react';
import { useMission } from '../state/mission';
import { useSession } from '../state/session';
import { CAN, ROLES, ROLE_ORDER } from '../lib/roles';
import { resetLocalScenario } from '../lib/backend';
import type { AccessRequest, Role, User } from '../types';
import { Chip, DataTable, Empty, OrbitLoader, PageHeader, Panel, Spinner } from '../components/ui';
import { dateTime } from '../lib/format';
import { AuditFeed, ModuleList, useAudit } from './parts';

const ACTIONS: [string, (r: Role) => boolean][] = [
  ['Prendre en charge une alerte', CAN.acknowledge],
  ['Transmettre une conjonction', CAN.escalate],
  ['Simuler et soumettre une manœuvre', CAN.simulate],
  ['Approuver ou rejeter', CAN.decide],
  ['Exécuter une manœuvre', CAN.execute],
  ['Consulter le journal d’audit', CAN.audit],
  ['Gérer les comptes', CAN.users],
];

export function AdminPage() {
  const { backend, mode } = useSession();
  const { data, refresh, toast } = useMission();
  const [users, setUsers] = useState<User[] | null>(null);
  const [requests, setRequests] = useState<AccessRequest[] | null>(null);
  const [version, setVersion] = useState(0);
  const audit = useAudit(true, `${data?.overview.updated_at}-${version}`);

  useEffect(() => {
    backend?.users().then(setUsers).catch(() => setUsers([]));
    backend?.accessRequests().then(setRequests).catch(() => setRequests([]));
  }, [backend, version]);
  if (!data) return <OrbitLoader label="Chargement de l’administration" />;

  return (
    <>
      <PageHeader title="Administration" lead="Comptes, droits par rôle, état d’intégration des modules et traçabilité des actions."
        actions={mode === 'local' ? (
          <button className="btn btn-danger" onClick={async () => { resetLocalScenario(); await refresh(); toast('Scénario local réinitialisé', 'info'); }}>Réinitialiser le scénario local</button>
        ) : null} />
      <Panel title="Demandes d’accès" subtitle="Un compte créé depuis la page d’inscription reste inactif tant qu’il n’est pas validé ici." className={requests?.length ? 'accent-pending' : ''}>
        {requests === null ? <OrbitLoader size={32} /> : requests.length ? (
          <ul className="queue">
            {requests.map((r) => <RequestRow key={r.email} request={r} onDone={() => setVersion((v) => v + 1)} />)}
          </ul>
        ) : <Empty title="Aucune demande en attente">Les nouvelles inscriptions apparaîtront ici.</Empty>}
      </Panel>

      <Panel title="Comptes" flush className="mt">
        {users ? (
          <DataTable columns={['Nom', 'Adresse', 'Rôle', 'État']}
            rows={users.map((u) => [
              <span className="user-cell"><span className="avatar" style={{ ['--hue' as string]: ROLES[u.role].hue }}>{ROLES[u.role].short}</span>{u.name}</span>,
              <span className="mono">{u.email}</span>, ROLES[u.role].label, <Chip tone={STATUS[u.status ?? 'active'][1]}>{STATUS[u.status ?? 'active'][0]}</Chip>,
            ])} />
        ) : <OrbitLoader size={32} />}
      </Panel>

      <Panel title="Droits par rôle" subtitle="Miroir des contrôles appliqués par l’API (dépendance require() dans FastAPI)." className="mt" flush>
        <div className="table-wrap">
          <table className="data-table matrix">
            <thead><tr><th>Action</th>{ROLE_ORDER.map((r) => <th key={r}>{ROLES[r].label}</th>)}</tr></thead>
            <tbody>
              {ACTIONS.map(([label, can]) => (
                <tr key={label}>
                  <td>{label}</td>
                  {ROLE_ORDER.map((r) => <td key={r} aria-label={can(r) ? 'Autorisé' : 'Non autorisé'}>{can(r) ? <Check size={16} className="tone-ok" /> : <Minus size={16} className="faint" />}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid-2 mt">
        <Panel title="Modules du pipeline"><ModuleList modules={data.modules} /></Panel>
        <Panel title="Journal d’audit"><AuditFeed entries={audit} limit={14} /></Panel>
      </div>
    </>
  );
}

const STATUS = { active: ['Actif', 'tone-ok'], pending: ['En attente', 'tone-dawn'], rejected: ['Refusé', 'risk-critical'] } as const;

function RequestRow({ request, onDone }: { request: AccessRequest; onDone: () => void }) {
  const { backend } = useSession();
  const { toast } = useMission();
  const [role, setRole] = useState<Role>(request.requested_role);
  const [busy, setBusy] = useState<'ok' | 'ko' | null>(null);
  async function decide(approve: boolean) {
    setBusy(approve ? 'ok' : 'ko');
    try {
      await backend!.decideRequest(request.email, approve, role);
      toast(approve ? `Accès accordé à ${request.name}` : `Demande de ${request.name} refusée`, approve ? 'ok' : 'info');
      onDone();
    } catch {
      toast('La décision n’a pas pu être enregistrée.', 'error');
    } finally {
      setBusy(null);
    }
  }
  return (
    <li className="queue-row request-row">
      <div>
        <span className="queue-title">{request.name}</span> <span className="mono small muted">{request.email}</span>
        <p className="queue-meta">Rôle demandé : {ROLES[request.requested_role].label}, le {dateTime(request.requested_at)}{request.motivation ? `. « ${request.motivation} »` : ''}</p>
      </div>
      <div className="request-actions">
        <label className="sr-only" htmlFor={`role-${request.email}`}>Rôle accordé</label>
        <select id={`role-${request.email}`} className="select select-sm" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {ROLE_ORDER.filter((r) => r !== 'admin').map((r) => <option key={r} value={r}>{ROLES[r].label}</option>)}
        </select>
        <button className="btn btn-danger btn-sm" disabled={busy !== null} onClick={() => decide(false)}>Refuser</button>
        <button className="btn btn-primary btn-sm" disabled={busy !== null} onClick={() => decide(true)}>{busy === 'ok' ? <Spinner /> : null} Accorder l’accès</button>
      </div>
    </li>
  );
}
