import { db, rpc } from './supabase.ts';
import { normalize } from './text.ts';
import type { Card, Duel, Exhibit, Facet, LocationRow, CatalogRow } from './types.ts';

export type Filters = { type?: string; brand?: string; series?: string; model?: string; concept?: string; district?: string; area?: string; tags: string[]; verified: boolean; q: string; sort: Sort };
export type Sort = 'puan' | 'oy' | 'yeni' | 'inceleme';
export const SORTS: Record<Sort, [label: string, column: string]> = {
  puan: ['En yüksek puan', 'rating'], oy: ['En çok oy alan', 'vote_count'], yeni: ['En yeni eklenen', 'published_at'], inceleme: ['En çok incelenen', 'view_count'],
};
export const PAGE = 24;

export async function listCards(f: Partial<Filters>, from = 0, size = PAGE): Promise<{ rows: Card[]; count: number }> {
  let q = db.from('exhibit_cards').select('*', { count: 'exact' });
  for (const k of ['type', 'brand', 'series', 'model', 'concept', 'district', 'area'] as const) if (f[k]) q = q.eq(k, f[k]!);
  if (f.verified) q = q.eq('verified', true);
  if (f.tags?.length) q = q.contains('tags', f.tags);
  for (const w of normalize(f.q ?? '').split(/\s+/).filter(Boolean).slice(0, 6)) q = q.ilike('search_text', `%${w.replace(/[%_\\]/g, '\\$&')}%`);
  const col = SORTS[f.sort ?? 'puan'][1];
  const { data, error, count } = await q.order(col, { ascending: false }).order('vote_count', { ascending: false }).order('id').range(from, from + size - 1);
  if (error) throw error;
  return { rows: data as Card[], count: count ?? 0 };
}
export async function cardsByIds(ids: number[]): Promise<Card[]> {
  if (!ids.length) return [];
  const { data, error } = await db.from('exhibit_cards').select('*').in('id', ids);
  if (error) throw error;
  return ids.map((id) => (data as Card[]).find((c) => c.id === id)).filter((c) => c !== undefined);
}
export async function cardsOf(username: string): Promise<Card[]> {
  const { data, error } = await db.from('exhibit_cards').select('*').eq('username', username).order('rating', { ascending: false });
  if (error) throw error;
  return data as Card[];
}

const EXHIBIT = 'id, owner_id, catalog_id, custom_model, concept, location_id, year, engine, fuel, color, nickname, story, tags, setup, status, reject_reason, submitted_at, catalog(*), locations(*), exhibit_photos(path, thumb, angle, position), profiles!exhibits_owner_id_fkey(username, instagram, verified)';
const sorted = (rows: unknown) => (rows as Exhibit[]).map((e) => ({ ...e, exhibit_photos: [...e.exhibit_photos].sort((a, b) => a.position - b.position) }));
export async function exhibits(by: { owner?: string; status?: string; id?: number }): Promise<Exhibit[]> {
  let q = db.from('exhibits').select(EXHIBIT);
  if (by.owner) q = q.eq('owner_id', by.owner);
  if (by.status) q = q.eq('status', by.status);
  if (by.id) q = q.eq('id', by.id);
  const { data, error } = await q.order('submitted_at', { ascending: by.status === 'pending' }).limit(100);
  if (error) throw error;
  return sorted(data);
}
export async function photosOf(id: number) {
  const { data, error } = await db.from('exhibit_photos').select('path, thumb, angle, position').eq('exhibit_id', id).order('position');
  if (error) throw error;
  return data as Exhibit['exhibit_photos'];
}

export async function lookups(): Promise<{ catalog: CatalogRow[]; locations: LocationRow[]; facets: Facet[] }> {
  const [c, l, f] = await Promise.all([db.from('catalog').select('*').order('id').limit(1000), db.from('locations').select('*').order('id'), db.from('exhibit_facets').select('*')]);
  const error = c.error ?? l.error ?? f.error;
  if (error) throw error;
  // Alfabetik sırala, "Diğer" en sonda kalsın.
  const last = (s: string) => (s === 'Diğer' ? 1 : 0);
  const catalog = (c.data as CatalogRow[]).sort((a, b) => last(a.brand) - last(b.brand) || a.brand.localeCompare(b.brand, 'tr') || a.id - b.id);
  return { catalog, locations: l.data as LocationRow[], facets: f.data as Facet[] };
}

export async function nextDuel(seen: string[]): Promise<Duel | null> {
  const [row] = await rpc<{ a_id: number; b_id: number; pool: string }[]>('next_duel', { p_seen: seen.slice(-300) });
  if (!row) return null;
  const [a, b] = await cardsByIds([row.a_id, row.b_id]);
  return a && b ? { a, b, pool: row.pool } : null;
}

/** Veritabanı kayıtları silinince geride kalan fotoğraf dosyalarını kaldırır. */
export async function removeFiles(paths: string[]) {
  if (paths.length) await Promise.all(BUCKETS.map((b) => db.storage.from(b).remove(paths)));
}
/** Hesap silinirken klasördeki her dosyayı kaldırır; yarım kalmış yüklemeler de dahil. */
export async function removeAllFiles(uid: string) {
  for (const b of BUCKETS) {
    const { data, error } = await db.storage.from(b).list(uid, { limit: 1000 });
    if (error) throw error;
    if (data.length) await db.storage.from(b).remove(data.map((f) => `${uid}/${f.name}`));
  }
}

// Kaldırılan serginin fotoğrafları herkese kapalı ikinci depoda durur.
const BUCKETS = ['photos', 'hidden-photos'] as const;
const filesOf = (e: Exhibit) => e.exhibit_photos.flatMap((p) => [p.path, p.thumb]);
/** Kaldırılan sergilerin kapalı depodaki dosyaları için kısa süreli adresler. Listede olmayan dosya hâlâ herkese açıktır. */
export async function hiddenUrls(list: Exhibit[]): Promise<Map<string, string>> {
  const paths = list.flatMap(filesOf);
  if (!paths.length) return new Map();
  const { data, error } = await db.storage.from('hidden-photos').createSignedUrls(paths, 600);
  if (error) throw error;
  return new Map(data.filter((x) => x.path && x.signedUrl && !x.error).map((x) => [x.path!, x.signedUrl!]));
}
export const isClosed = (e: Exhibit, urls: Map<string, string>) => filesOf(e).every((p) => urls.has(p));
/** Fotoğrafları açık ve kapalı depo arasında taşır. Yarım kalırsa yeniden çağrılabilir. */
export async function moveFiles(e: Exhibit, hide: boolean) {
  const closed = await hiddenUrls([e]), [from, to] = hide ? BUCKETS : [BUCKETS[1], BUCKETS[0]];
  for (const p of filesOf(e)) if (closed.has(p) !== hide) {
    const { error } = await db.storage.from(from).move(p, p, { destinationBucket: to });
    if (error) throw error;
  }
}
