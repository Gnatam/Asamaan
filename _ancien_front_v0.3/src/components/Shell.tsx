import { useEffect, useState, type ComponentType } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, BellRing, FileBarChart2, Gauge, Globe2, LogOut, Orbit, Rocket, Satellite, ShieldCheck, UserRound,
} from 'lucide-react';
import { useSession, useUser } from '../state/session';
import { useMission } from '../state/mission';
import { ROLES, canSee, type Section } from '../lib/roles';
import { clockUTC } from '../lib/format';

interface NavItem { section: Section; to: string; label: string; icon: ComponentType<{ size?: number; strokeWidth?: number }> }

const NAV: NavItem[] = [
  { section: 'dashboard', to: '/', label: 'Vue d’ensemble', icon: Gauge },
  { section: 'orbit', to: '/orbit', label: 'Vue orbitale', icon: Globe2 },
  { section: 'conjunctions', to: '/conjunctions', label: 'Conjonctions', icon: Orbit },
  { section: 'alerts', to: '/alerts', label: 'Alertes', icon: BellRing },
  { section: 'maneuvers', to: '/maneuvers', label: 'Manœuvres', icon: Rocket },
  { section: 'objects', to: '/objects', label: 'Catalogue', icon: Satellite },
  { section: 'pipeline', to: '/pipeline', label: 'Chaîne radar–optique', icon: Activity },
  { section: 'reports', to: '/reports', label: 'Rapports', icon: FileBarChart2 },
  { section: 'admin', to: '/admin', label: 'Administration', icon: ShieldCheck },
];

const TITLES: [string, string][] = [
  ['/orbit', 'Vue orbitale'], ['/conjunctions', 'Conjonctions'], ['/alerts', 'Alertes'], ['/maneuvers', 'Manœuvres'],
  ['/objects', 'Catalogue'], ['/pipeline', 'Chaîne radar–optique'], ['/reports', 'Rapports'], ['/admin', 'Administration'], ['/profile', 'Mon profil'],
];

function useClock() {
  const [now, setNow] = useState(() => clockUTC());
  useEffect(() => { const t = setInterval(() => setNow(clockUTC()), 1000); return () => clearInterval(t); }, []);
  return now;
}

export function Shell() {
  const user = useUser();
  const { mode, logout } = useSession();
  const { data, live } = useMission();
  const location = useLocation();
  const navigate = useNavigate();
  const clock = useClock();
  const role = ROLES[user.role];

  // Compteurs utiles au rôle connecté, affichés dans la navigation.
  const badges: Partial<Record<Section, number>> = {};
  if (data) {
    badges.alerts = data.alerts.filter((a) => a.status === 'new').length;
    if (user.role === 'director') badges.maneuvers = data.maneuvers.filter((m) => m.workflow === 'submitted').length;
    if (user.role === 'operator') badges.maneuvers = data.maneuvers.filter((m) => m.workflow === 'approved').length;
    if (user.role === 'engineer') badges.conjunctions = data.conjunctions.filter((c) => c.status === 'escalated').length;
  }

  const title = TITLES.find(([p]) => location.pathname.startsWith(p))?.[1] ?? 'Vue d’ensemble';
  const link = mode === 'local'
    ? { text: 'Scénario local', tone: 'tone-dawn', hint: 'API injoignable : données et actions conservées dans ce navigateur.' }
    : live
      ? { text: 'Flux temps réel', tone: 'tone-ok', hint: 'API et WebSocket connectés.' }
      : { text: 'API sans flux', tone: 'tone-dawn', hint: 'API joignable, WebSocket en reconnexion.' };

  return (
    <div className="shell">
      <aside className="rail" aria-label="Navigation principale">
        <NavLink to="/" className="rail-brand" aria-label="SORA, vue d’ensemble">
          <SoraMark />
          <span className="rail-word">SORA</span>
        </NavLink>
        <nav className="rail-nav">
          {NAV.filter((n) => canSee(user.role, n.section)).map(({ section, to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `rail-link ${isActive ? 'is-active' : ''}`} title={label}>
              <Icon size={18} strokeWidth={1.7} />
              <span className="rail-label">{label}</span>
              {badges[section] ? <span className="rail-badge" aria-label={`${badges[section]} en attente`}>{badges[section]}</span> : null}
            </NavLink>
          ))}
        </nav>
        <div className="rail-foot">
          <NavLink to="/profile" className={({ isActive }) => `rail-user ${isActive ? 'is-active' : ''}`} title="Mon profil">
            <span className="avatar" style={{ ['--hue' as string]: role.hue }}>{role.short}</span>
            <span className="rail-label rail-user-text"><strong>{user.name}</strong><small>{role.label}</small></span>
          </NavLink>
        </div>
      </aside>

      <div className="stage">
        <header className="strip">
          <div className="strip-title">{title}</div>
          <div className="strip-right">
            <span className={`strip-link ${link.tone}`} title={link.hint}><i className="beacon" />{link.text}</span>
            <span className="strip-clock" aria-label="Heure UTC"><span className="mono">{clock}</span> UTC</span>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/profile')} aria-label="Mon profil"><UserRound size={16} /></button>
            <button className="btn btn-ghost btn-sm" aria-label="Se déconnecter" onClick={() => logout('Vous êtes déconnecté.')}><LogOut size={16} /><span className="hide-sm">Se déconnecter</span></button>
          </div>
        </header>
        <main className="page" key={location.pathname}>
          <Outlet />
        </main>
        <footer className="foot">
          <span>SORA, Safe Orbit Risk Assessment</span>
          <span>Prototype académique. Aucune donnée orbitale réelle, aucune commande de satellite.</span>
        </footer>
      </div>
    </div>
  );
}

/** Emblème : orbite inclinée autour d'un limbe terrestre. */
export function SoraMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="sora-mark">
      <circle cx="16" cy="16" r="8" fill="#0b1a3e" stroke="#7fd6ff" strokeWidth="1.2" />
      <path d="M8.5 19.5a8 8 0 0 0 15 0" fill="none" stroke="#ffb27a" strokeWidth="1.4" strokeLinecap="round" />
      <ellipse cx="16" cy="16" rx="14.5" ry="5.2" fill="none" stroke="#7fd6ff" strokeOpacity=".7" strokeWidth="1" transform="rotate(-24 16 16)" />
      <circle cx="28.4" cy="10.6" r="1.8" fill="#e7ecff" />
    </svg>
  );
}
