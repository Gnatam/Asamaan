import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { AccessRequest, RegisterRequest, User } from '../types';
import {
  ApiError, HttpBackend, LocalBackend, apiLogin, apiReachable, apiRegister, localLogin, localRegister,
  type BackendMode, type MissionBackend,
} from '../lib/backend';

interface StoredSession { user: User; token: string; mode: BackendMode; expiresAt: string }

interface SessionValue {
  user: User | null;
  token: string | null;
  mode: BackendMode | null;
  backend: MissionBackend | null;
  /** Vrai juste après une connexion : affiche la séquence de démarrage. */
  booting: boolean;
  endBoot: () => void;
  /** Message affiché sur l'écran de connexion (session expirée, déconnexion…). */
  notice: string | null;
  login: (email: string, password: string, remember?: boolean) => Promise<void>;
  /** Demande de compte : créée en attente, validée ensuite par un administrateur. */
  register: (body: RegisterRequest) => Promise<AccessRequest>;
  logout: (notice?: string) => void;
}

const KEY = 'asamaan-session-v3';
const LOCAL_TTL_MS = 8 * 3_600_000;
const SessionContext = createContext<SessionValue | null>(null);

// « Se souvenir de moi » : session gardée dans localStorage (survit à la fermeture du navigateur),
// sinon dans sessionStorage (effacée à la fermeture de l'onglet).
function readSession(): StoredSession | null {
  for (const store of [sessionStorage, localStorage]) {
    try {
      const raw = store.getItem(KEY);
      if (!raw) continue;
      const value = JSON.parse(raw) as StoredSession;
      if (new Date(value.expiresAt).getTime() > Date.now()) return value;
      store.removeItem(KEY);
    } catch { /* stockage indisponible */ }
  }
  return null;
}

function clearSession() {
  for (const store of [sessionStorage, localStorage]) {
    try { store.removeItem(KEY); } catch { /* rien */ }
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredSession | null>(readSession);
  const [booting, setBooting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const logout = useCallback((message?: string) => {
    clearSession();
    setSession(null);
    setBooting(false);
    setNotice(message ?? null);
  }, []);

  const login = useCallback(async (email: string, password: string, remember = false) => {
    setNotice(null);
    let next: StoredSession;
    if (await apiReachable()) {
      const res = await apiLogin(email.trim().toLowerCase(), password);
      next = { user: res.user, token: res.token, mode: 'api', expiresAt: res.expires_at };
    } else {
      const user = await localLogin(email, password);
      next = { user, token: 'local', mode: 'local', expiresAt: new Date(Date.now() + LOCAL_TTL_MS).toISOString() };
    }
    clearSession();
    try { (remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(next)); } catch { /* navigation privée */ }
    setBooting(true);
    setSession(next);
  }, []);

  const register = useCallback(async (body: RegisterRequest) => {
    return (await apiReachable()) ? apiRegister(body) : localRegister(body);
  }, []);

  const backend = useMemo<MissionBackend | null>(() => {
    if (!session) return null;
    return session.mode === 'api'
      ? new HttpBackend(session.token, () => logout('Votre session a expiré. Reconnectez-vous pour continuer.'))
      : new LocalBackend(session.user);
  }, [session, logout]);

  const value: SessionValue = {
    user: session?.user ?? null,
    token: session?.token ?? null,
    mode: session?.mode ?? null,
    backend,
    booting,
    endBoot: () => setBooting(false),
    notice,
    login,
    register,
    logout,
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('SessionProvider manquant');
  return value;
}

/** Variante pour les pages protégées : l'utilisateur est garanti. */
export function useUser(): User {
  const { user } = useSession();
  if (!user) throw new Error('Page protégée rendue sans session');
  return user;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 422) return 'Certaines informations ne sont pas valides. Vérifiez les champs.';
    return error.message;
  }
  if (error instanceof DOMException && error.name === 'TimeoutError') return 'Le serveur ne répond pas. Vérifiez que l’API est lancée.';
  if (error instanceof TypeError) return 'Connexion au serveur impossible.';
  return 'Une erreur inattendue est survenue.';
}
