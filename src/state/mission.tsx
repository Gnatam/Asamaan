import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { EventMessage, MissionData } from '../types';
import { WS_URL } from '../lib/backend';
import { errorMessage, useSession } from './session';

interface Toast { id: number; text: string; tone: 'ok' | 'error' | 'info' }

interface MissionValue {
  data: MissionData | null;
  loading: boolean;
  error: string | null;
  live: boolean;
  lastEvent: EventMessage | null;
  refresh: () => Promise<void>;
  /** Exécute une action métier, rafraîchit les données et affiche le résultat. */
  run: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
  toast: (text: string, tone?: Toast['tone']) => void;
}

const MissionContext = createContext<MissionValue | null>(null);

export function MissionProvider({ children }: { children: ReactNode }) {
  const { backend, token, mode } = useSession();
  const [data, setData] = useState<MissionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [lastEvent, setLastEvent] = useState<EventMessage | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const refresh = useCallback(async () => {
    if (!backend) return;
    try {
      setData(await backend.load());
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [backend]);

  useEffect(() => { setLoading(true); void refresh(); }, [refresh]);

  const run = useCallback(async (action: () => Promise<unknown>, success: string) => {
    try {
      await action();
      await refresh();
      toast(success, 'ok');
      return true;
    } catch (e) {
      toast(errorMessage(e), 'error');
      return false;
    }
  }, [refresh, toast]);

  // Flux temps réel (mode API uniquement), reconnexion avec délai progressif.
  useEffect(() => {
    if (mode !== 'api' || !token) return;
    let socket: WebSocket | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let retries = 0;
    const connect = () => {
      if (stopped) return;
      socket = new WebSocket(`${WS_URL}?token=${encodeURIComponent(token)}`);
      socket.onopen = () => { retries = 0; setLive(true); };
      socket.onmessage = (ev) => {
        try {
          const event = JSON.parse(String(ev.data)) as EventMessage;
          if (typeof event.type !== 'string') return;
          setLastEvent(event);
          if (event.type !== 'simulation.tick' && event.type !== 'connection.ready') void refresh();
        } catch { /* message ignoré */ }
      };
      socket.onclose = (ev) => {
        setLive(false);
        if (!stopped && ev.code !== 4401) timer = setTimeout(connect, Math.min(1000 * 2 ** Math.min(retries++, 5), 30_000));
      };
      socket.onerror = () => socket?.close();
    };
    connect();
    return () => { stopped = true; clearTimeout(timer); socket?.close(); setLive(false); };
  }, [mode, token, refresh]);

  return (
    <MissionContext.Provider value={{ data, loading, error, live, lastEvent, refresh, run, toast }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast toast-${t.tone}`}>{t.text}</div>)}
      </div>
    </MissionContext.Provider>
  );
}

export function useMission() {
  const value = useContext(MissionContext);
  if (!value) throw new Error('MissionProvider manquant');
  return value;
}
