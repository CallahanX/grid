import { rpc } from './supabase.ts';

// Giriş yapmamış ziyaretçinin ilk oyları cihazında bekler, girişten sonra gerçek oya dönüşür.
export const GUEST_LIMIT = 3;
const KEY = 'grid-bekleyen-oylar';
type Pending = { winner: number; loser: number };

export function pendingVotes(): Pending[] {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Pending[]).slice(0, GUEST_LIMIT); } catch { return []; }
}
export function addPending(v: Pending) {
  try { localStorage.setItem(KEY, JSON.stringify([...pendingVotes(), v])); } catch { /* gizli sekmede saklanamayabilir */ }
}
/** Sayılan oy sayısını döner. Kendi aracı ya da tekrar gibi geçersiz oylar sessizce düşer. */
export async function flushPending(): Promise<number> {
  const list = pendingVotes();
  if (!list.length) return 0;
  localStorage.removeItem(KEY);
  let ok = 0;
  for (const v of list) try { await rpc('cast_vote', { p_winner: v.winner, p_loser: v.loser }); ok++; } catch { /* geçersiz oy */ }
  return ok;
}
