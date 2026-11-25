import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, BellRing, FileBarChart2, Gauge, Globe2, LogOut, Orbit, PanelLeftClose, PanelLeftOpen, Rocket, Satellite, ShieldCheck, UserRound,
} from 'lucide-react';
import { useSession, useUser } from '../state/session';
import { useMission } from '../state/mission';
import { ROLES, canSee, type Section } from '../lib/roles';
import { clockUTC, tcaText } from '../lib/format';
import { nextApproach } from '../pages/parts';

type Icon = ComponentType<{ size?: number; strokeWidth?: number }>;
interface NavItem { section: Section; to: string; label: string; icon: Icon }

/** Navigation regroupée par activité : surveiller, analyser, décider, administrer. */
const GROUPS: { name: string; items: NavItem[] }[] = [
  {
    name: 'Surveillance',
    items: [
      { section: 'dashboard', to: '/', label: 'Vue d’ensemble', icon: Gauge },
      { section: 'orbit', to: '/orbit', label: 'Vue orbitale', icon: Globe2 },
      { section: 'alerts', to: '/alerts', label: 'Alertes', icon: BellRing },
    ],
  },
  {
    name: 'Analyse',
    items: [
      { section: 'conjunctions', to: '/conjunctions', label: 'Conjonctions', icon: Orbit },
      { section: 'objects', to: '/objects', label: 'Catalogue', icon: Satellite },
      { section: 'pipeline', to: '/pipeline', label: 'Chaîne radar–optique', icon: Activity },
    ],
  },
  {
    name: 'Décision',
    items: [
      { section: 'maneuvers', to: '/maneuvers', label: 'Manœuvres', icon: Rocket },
      { section: 'reports', to: '/reports', label: 'Rapports', icon: FileBarChart2 },
    ],
  },
  { name: 'Système', items: [{ section: 'admin', to: '/admin', label: 'Administration', icon: ShieldCheck }] },
];

const TITLES: [string, string][] = [
  ['/orbit', 'Vue orbitale'], ['/conjunctions', 'Conjonctions'], ['/alerts', 'Alertes'], ['/maneuvers', 'Manœuvres'],
  ['/objects', 'Catalogue'], ['/pipeline', 'Chaîne radar–optique'], ['/reports', 'Rapports'], ['/admin', 'Administration'], ['/profile', 'Mon profil'],
];

const COLLAPSE_KEY = 'asamaan-rail-collapsed';

function useClock() {
  const [now, setNow] = useState(() => clockUTC());
  useEffect(() => { const t = setInterval(() => setNow(clockUTC()), 1000); return () => clearInterval(t); }, []);
  return now;
}

/** Vrai quand l'écran est trop étroit pour la barre dépliée. */
function useNarrow(query = '(max-width: 1180px)') {
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return narrow;
}

export function Shell() {
  const user = useUser();
  const { mode, logout } = useSession();
  const { data, live } = useMission();
  const location = useLocation();
  const navigate = useNavigate();
  const clock = useClock();
  const narrow = useNarrow();
  const role = ROLES[user.role];
  const [pinnedCollapsed, setPinnedCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; }
  });
  const collapsed = pinnedCollapsed || narrow;
  const toggle = () => setPinnedCollapsed((v) => {
    try { localStorage.setItem(COLLAPSE_KEY, v ? '0' : '1'); } catch { /* rien */ }
    return !v;
  });

  // Indicateur « satellite » : glisse le long de la trace jusqu'au lien actif.
  const navRef = useRef<HTMLElement>(null);
  const [satY, setSatY] = useState<number | null>(null);
  useLayoutEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>('.rail-link.is-active');
    setSatY(active ? active.offsetTop + active.offsetHeight / 2 : null);
  }, [location.pathname, collapsed, user.role]);

  // Compteurs utiles au rôle connecté, affichés dans la navigation.
  const badges: Partial<Record<Section, number>> = {};
  if (data) {
    badges.alerts = data.alerts.filter((a) => a.status === 'new').length;
    if (user.role === 'director') badges.maneuvers = data.maneuvers.filter((m) => m.workflow === 'submitted').length;
    if (user.role === 'operator') badges.maneuvers = data.maneuvers.filter((m) => m.workflow === 'approved').length;
    if (user.role === 'engineer') badges.conjunctions = data.conjunctions.filter((c) => c.status === 'escalated').length;
  }
  const next = data ? nextApproach(data.conjunctions) : undefined;

  const title = TITLES.find(([p]) => location.pathname.startsWith(p))?.[1] ?? 'Vue d’ensemble';
  const link = mode === 'local'
    ? { text: 'Scénario local', tone: 'tone-dawn', hint: 'API injoignable : données et actions conservées dans ce navigateur.' }
    : live
      ? { text: 'Flux temps réel', tone: 'tone-ok', hint: 'API et WebSocket connectés.' }
      : { text: 'API sans flux', tone: 'tone-dawn', hint: 'API joignable, WebSocket en reconnexion.' };
  const doLogout = () => logout('Vous êtes déconnecté.');

  return (
    <div className={`shell ${collapsed ? 'is-collapsed' : ''}`}>
      <aside className={`rail ${collapsed ? 'is-collapsed' : ''}`} aria-label="Navigation principale">
        <div className="rail-head">
          <NavLink to="/" className="rail-brand" aria-label="ASAMAAN, vue d’ensemble">
            <AsamaanMark size={32} />
            <span className="rail-word">ASAMAAN</span>
          </NavLink>
          {!narrow ? (
            <button className="rail-toggle" onClick={toggle} aria-label={collapsed ? 'Déplier la navigation' : 'Réduire la navigation'} title={collapsed ? 'Déplier' : 'Réduire'}>
              {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>
          ) : null}
        </div>

        <nav className="rail-nav" ref={navRef}>
          <span className="rail-track" aria-hidden="true" />
          {satY !== null ? <span className="rail-sat" style={{ transform: `translateY(${satY}px)` }} aria-hidden="true" /> : null}
          {GROUPS.map((group) => {
            const items = group.items.filter((n) => canSee(user.role, n.section));
            if (!items.length) return null;
            return (
              <div className="rail-group" key={group.name}>
                <span className="rail-group-name">{group.name}</span>
                {items.map(({ section, to, label, icon: Icon }) => (
                  <NavLink key={to} to={to} end={to === '/'} title={collapsed ? label : undefined}
                    className={({ isActive }) => `rail-link ${isActive ? 'is-active' : ''}`}>
                    <span className="rail-icon"><Icon size={18} strokeWidth={1.7} /></span>
                    <span className="rail-label">{label}</span>
                    {badges[section] ? <span className="rail-badge" aria-label={`${badges[section]} en attente`}>{badges[section]}</span> : null}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>

        <div className="rail-foot">
          {next && !collapsed ? (
            <Link to={`/conjunctions/${next.id}`} className={`rail-next risk-${next.risk_level}`}>
              <span className="rail-next-label">Prochaine approche</span>
              <span className="rail-next-time">{tcaText(next.tca)}</span>
              <span className="rail-next-pair">{next.primary_id} / {next.secondary_id}</span>
            </Link>
          ) : null}
          <div className="rail-user">
            <NavLink to="/profile" className="rail-user-link" title="Mon profil">
              <span className="avatar" style={{ ['--hue' as string]: role.hue }}>{role.short}</span>
              <span className="rail-user-text"><strong>{user.name}</strong><small>{role.label}</small></span>
            </NavLink>
            <button className="rail-logout" onClick={doLogout} aria-label="Se déconnecter" title="Se déconnecter"><LogOut size={16} /></button>
          </div>
        </div>
      </aside>

      <div className="stage">
        <header className="strip">
          <div className="strip-title">{title}</div>
          <div className="strip-right">
            <span className={`strip-link ${link.tone}`} title={link.hint}><i className="beacon" />{link.text}</span>
            <span className="strip-clock" aria-label="Heure UTC"><span className="mono">{clock}</span> UTC</span>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/profile')} aria-label="Mon profil"><UserRound size={16} /></button>
            <button className="btn btn-ghost btn-sm show-sm" aria-label="Se déconnecter" onClick={doLogout}><LogOut size={16} /></button>
          </div>
        </header>
        <main className="page" key={location.pathname}>
          <Outlet />
        </main>
        <footer className="foot">
          <span>ASAMAAN, la clairvoyance au service de l’orbite</span>
          <span>Prototype académique. Aucune donnée orbitale réelle, aucune commande de satellite.</span>
        </footer>
      </div>
    </div>
  );
}

/** Emblème : orbite inclinée autour d'un limbe terrestre. */
export function AsamaanMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="asamaan-mark">
      <circle cx="16" cy="16" r="8" fill="#0b1a3e" stroke="#7fd6ff" strokeWidth="1.2" />
      <path d="M8.5 19.5a8 8 0 0 0 15 0" fill="none" stroke="#ffb27a" strokeWidth="1.4" strokeLinecap="round" />
      <ellipse cx="16" cy="16" rx="14.5" ry="5.2" fill="none" stroke="#7fd6ff" strokeOpacity=".7" strokeWidth="1" transform="rotate(-24 16 16)" />
      <circle cx="28.4" cy="10.6" r="1.8" fill="#e7ecff" />
    </svg>
  );
}
