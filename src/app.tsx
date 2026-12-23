import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { lookups } from './lib/data.ts';
import { flushPending } from './lib/guestVotes.ts';
import { db, message, rpc } from './lib/supabase.ts';
import type { CatalogRow, Facet, LocationRow, Profile } from './lib/types.ts';

/** Veri çekme: ilk yüklemede null, yenilemede eski veri ekranda kalır. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, set] = useState<{ data: T | null; error: string }>({ data: null, error: '' });
  const [turn, setTurn] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true;
    fn().then((data) => live && set({ data, error: '' }), (e) => live && set((s) => ({ ...s, error: message(e) })));
    return () => { live = false; };
  }, [...deps, turn]);
  return { ...state, reload: useCallback(() => setTurn((t) => t + 1), []) };
}

type Lookups = { catalog: CatalogRow[]; locations: LocationRow[]; facets: Facet[] };
type App = {
  ready: boolean; session: Session | null; profile: Profile | null; moderator: boolean; unread: number;
  lookups: Lookups | null; lookupError: string; refresh: () => Promise<void>; reloadLookups: () => void; toast: (t: string) => void;
};
const Ctx = createContext<App | null>(null);
export const useApp = () => useContext(Ctx)!;

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<{ profile: Profile | null; moderator: boolean; unread: number }>({ profile: null, moderator: false, unread: 0 });
  const [note, setNote] = useState('');
  const timer = useRef(0);
  const look = useLoad(lookups, []);
  const toast = useCallback((t: string) => { setNote(t); clearTimeout(timer.current); timer.current = window.setTimeout(() => setNote(''), 4000); }, []);

  useEffect(() => {
    db.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    return db.auth.onAuthStateChange((_e, s) => setSession(s)).data.subscription.unsubscribe;
  }, []);

  const uid = session?.user.id;
  const refresh = useCallback(async () => {
    if (!uid) return setMe({ profile: null, moderator: false, unread: 0 });
    const [p, role, n] = await Promise.all([
      db.from('profiles').select('id, username, display_name, location_id, instagram, verified').eq('id', uid).maybeSingle(),
      rpc<string>('my_role').catch(() => 'member'),
      db.from('notifications').select('id', { count: 'exact', head: true }).eq('read', false),
    ]);
    setMe({ profile: p.data, moderator: role === 'moderator', unread: n.count ?? 0 });
  }, [uid]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (uid) void flushPending().then((n) => { if (n) toast(`${n} oyun hesabına işlendi.`); });
  }, [uid, toast]);

  const value = useMemo(() => ({ ready, session, ...me, lookups: look.data, lookupError: look.error, refresh, reloadLookups: look.reload, toast }), [ready, session, me, look.data, look.error, look.reload, refresh, toast]);
  return <Ctx.Provider value={value}>{children}<div className="toast" role="status" hidden={!note}>{note}</div></Ctx.Provider>;
}
