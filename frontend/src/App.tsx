import type { ReactNode } from 'react';
import { HashRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { SessionProvider, useSession, useUser } from './state/session';
import { MissionProvider, useMission } from './state/mission';
import { canSee, type Section } from './lib/roles';
import { SpaceBackdrop } from './components/Starfield';
import { Shell } from './components/Shell';
import { BootSequence } from './components/BootSequence';
import { LandingPage } from './pages/Landing';
import { LoginPage, SignupPage } from './pages/Auth';
import { Dashboard } from './pages/Dashboard';
import { OrbitPage } from './pages/Orbit';
import { ObjectsPage, ObjectDetail } from './pages/Objects';
import { ConjunctionsPage, ConjunctionDetail } from './pages/Conjunctions';
import { AlertsPage } from './pages/Alerts';
import { ManeuversPage } from './pages/Maneuvers';
import { PipelinePage } from './pages/Pipeline';
import { ReportsPage } from './pages/Reports';
import { AdminPage } from './pages/Admin';
import { ProfilePage } from './pages/Profile';
import { Forbidden } from './pages/Forbidden';

/** Toute la partie applicative exige une session. */
function Protected() {
  const { user, notice } = useSession();
  const location = useLocation();
  // Visiteur : page d'accueil. Après une déconnexion ou une session expirée : directement la connexion.
  if (!user) return <Navigate to={notice ? '/login' : '/accueil'} replace state={{ from: location.pathname }} />;
  return (
    <MissionProvider>
      <BootGate />
      <Outlet />
    </MissionProvider>
  );
}

function BootGate() {
  const { user, mode, booting, endBoot } = useSession();
  const { data, error } = useMission();
  if (!booting || !user || !mode) return null;
  return <BootSequence user={user} mode={mode} ready={Boolean(data) || Boolean(error)} onDone={endBoot} />;
}

/** Garde de rôle : affiche une page explicative plutôt qu'une redirection muette. */
function Allow({ section, children }: { section: Section; children: ReactNode }) {
  const user = useUser();
  return canSee(user.role, section) ? <>{children}</> : <Forbidden section={section} />;
}

/** Pages publiques : un utilisateur déjà connecté est renvoyé vers l'application. */
function PublicOnly({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  return user ? <Navigate to={from && !['/login', '/signup', '/accueil'].includes(from) ? from : '/'} replace /> : <>{children}</>;
}

export default function App() {
  return (
    <SessionProvider>
      {/* HashRouter : les routes fonctionnent aussi sur un hébergement statique sans réécriture serveur. */}
      <HashRouter>
        <SpaceBackdrop />
        <Routes>
          <Route path="/accueil" element={<PublicOnly><LandingPage /></PublicOnly>} />
          <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
          <Route path="/signup" element={<PublicOnly><SignupPage /></PublicOnly>} />
          <Route element={<Protected />}>
            <Route element={<Shell />}>
              <Route index element={<Dashboard />} />
              <Route path="orbit" element={<Allow section="orbit"><OrbitPage /></Allow>} />
              <Route path="objects" element={<Allow section="objects"><ObjectsPage /></Allow>} />
              <Route path="objects/:id" element={<Allow section="objects"><ObjectDetail /></Allow>} />
              <Route path="conjunctions" element={<Allow section="conjunctions"><ConjunctionsPage /></Allow>} />
              <Route path="conjunctions/:id" element={<Allow section="conjunctions"><ConjunctionDetail /></Allow>} />
              <Route path="alerts" element={<Allow section="alerts"><AlertsPage /></Allow>} />
              <Route path="maneuvers" element={<Allow section="maneuvers"><ManeuversPage /></Allow>} />
              <Route path="pipeline" element={<Allow section="pipeline"><PipelinePage /></Allow>} />
              <Route path="reports" element={<Allow section="reports"><ReportsPage /></Allow>} />
              <Route path="admin" element={<Allow section="admin"><AdminPage /></Allow>} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Route>
        </Routes>
      </HashRouter>
    </SessionProvider>
  );
}
