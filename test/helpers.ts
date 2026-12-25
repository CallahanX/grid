import { execFileSync } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Yerel Supabase anahtarları. Testler yalnızca 127.0.0.1'e bağlanır.
const raw = execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const env = JSON.parse(raw.slice(raw.indexOf('{')));
export const URL_ = env.API_URL as string;
export const KEY = env.PUBLISHABLE_KEY as string;
if (!/127\.0\.0\.1|localhost/.test(URL_)) throw new Error('Testler yalnızca yerel veritabanında çalışır.');

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
export const admin = createClient(URL_, env.SECRET_KEY, opts);
export const anon = () => createClient(URL_, KEY, opts);

export type TestUser = { id: string; email: string; db: SupabaseClient };
export async function user(name: string): Promise<TestUser> {
  const email = `${name}-${crypto.randomUUID().slice(0, 8)}@test.local`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'test-parola-1', email_confirm: true });
  if (error) throw error;
  const db = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: email } });
  const s = await db.auth.signInWithPassword({ email, password: 'test-parola-1' });
  if (s.error) throw s.error;
  return { id: data.user.id, email, db };
}

const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AR//Z', 'base64');
export async function photos(u: TestUser, n = 3, body: Buffer = jpeg) {
  const out: { path: string; thumb: string; angle: string }[] = [];
  for (let i = 0; i < n; i++) {
    const path = `${u.id}/${crypto.randomUUID()}.jpg`;
    const thumb = path.replace('.jpg', '-k.jpg');
    for (const p of [path, thumb]) {
      const { error } = await u.db.storage.from('photos').upload(p, body, { contentType: 'image/jpeg' });
      if (error) throw error;
    }
    out.push({ path, thumb, angle: 'Dış' });
  }
  return out;
}

export async function ids(model = 'E36', area = 'Batıkent') {
  const c = await admin.from('catalog').select('id').eq('model', model).limit(1).single();
  const l = await admin.from('locations').select('id').eq('area', area).limit(1).single();
  return { catalog_id: c.data!.id as number, location_id: l.data!.id as number };
}
export const car = (extra: object) => ({ concept: 'Alman', year: 1997, engine: '320i', fuel: 'Benzin', color: 'Mavi', tags: ['Jant'], setup: { 'Dış Görünüm': ['Ön lip'] }, declared: true, ...extra });
export async function exhibit(u: TestUser, extra: object = {}) {
  const { data, error } = await u.db.rpc('submit_exhibit', { p: car({ ...(await ids()), ...extra }), p_photos: await photos(u) });
  if (error) throw error;
  return data as number;
}
/** Moderatör, o an gördüğü hâli onaylar ya da sebebiyle reddeder. */
export async function review(m: TestUser, id: number, reason?: string) {
  const { data } = await m.db.from('exhibits').select('submitted_at').eq('id', id).single();
  return m.db.rpc('review_exhibit', { p_id: id, p_approve: !reason, p_reason: reason, p_seen: data?.submitted_at });
}
/** Hesabın bütün dosyalarını siler; site hesabı silmeden önce aynısını yapar. */
export async function clean(u: TestUser) {
  for (const b of ['photos', 'hidden-photos']) {
    const { data } = await u.db.storage.from(b).list(u.id, { limit: 1000 });
    if (data?.length) await u.db.storage.from(b).remove(data.map((f) => `${u.id}/${f.name}`));
  }
}
