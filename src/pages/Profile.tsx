import { Link } from 'react-router-dom';
import { useSession, useUser } from '../state/session';
import { ROLES } from '../lib/roles';
import { KV, PageHeader, Panel } from '../components/ui';

const SECTION_LABEL = {
  dashboard: 'Vue d’ensemble', orbit: 'Vue orbitale', objects: 'Catalogue', conjunctions: 'Conjonctions', alerts: 'Alertes',
  pipeline: 'Chaîne radar–optique', maneuvers: 'Manœuvres', reports: 'Rapports', admin: 'Administration', profile: 'Mon profil',
} as const;
const SECTION_PATH = {
  dashboard: '/', orbit: '/orbit', objects: '/objects', conjunctions: '/conjunctions', alerts: '/alerts',
  pipeline: '/pipeline', maneuvers: '/maneuvers', reports: '/reports', admin: '/admin', profile: '/profile',
} as const;

export function ProfilePage() {
  const user = useUser();
  const { mode, logout } = useSession();
  const role = ROLES[user.role];
  return (
    <>
      <PageHeader title="Mon profil" actions={<button className="btn btn-danger" onClick={() => logout('Vous êtes déconnecté.')}>Se déconnecter</button>} />
      <div className="grid-2">
        <Panel>
          <div className="profile-id">
            <span className="avatar avatar-lg" style={{ ['--hue' as string]: role.hue }}>{role.short}</span>
            <div><h2>{user.name}</h2><p className="muted">{user.title}</p></div>
          </div>
          <p className="profile-mission">{role.mission}</p>
          <KV rows={[
            ['Adresse', <span className="mono">{user.email}</span>],
            ['Rôle', role.label],
            ['Source des données', mode === 'api' ? 'API de mission (FastAPI)' : 'Scénario local du navigateur'],
          ]} />
        </Panel>
        <Panel title="Espaces accessibles">
          <ul className="section-list">
            {role.sections.filter((s) => s !== 'profile').map((s) => <li key={s}><Link className="link" to={SECTION_PATH[s]}>{SECTION_LABEL[s]}</Link></li>)}
          </ul>
        </Panel>
      </div>
    </>
  );
}
