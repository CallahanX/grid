// Güvenlik kontrolünde bulunan açıkların her biri burada saldırı olarak denenir.
import { beforeAll, describe, expect, it } from 'vitest';
import { admin, anon, car, clean, exhibit, ids, photos, review, URL_, user, type TestUser } from './helpers';

let owner: TestUser, rival: TestUser, mod: TestUser, base: Awaited<ReturnType<typeof ids>>;
const get = async (id: number) => (await admin.from('exhibits').select('status, rating, vote_count, win_count, view_count, story').eq('id', id).single()).data!;
const many = async (n: number) => {
  const { data, error } = await admin.from('exhibits').insert(Array.from({ length: n }, () => ({ owner_id: owner.id, ...base, concept: 'Alman', year: 2000, engine: 'x', fuel: 'Benzin', color: 'xx', status: 'approved' }))).select('id');
  if (error) throw error;
  return data.map((x) => x.id as number);
};
const http = async (path: string) => (await fetch(`${URL_}/storage/v1/object/public/photos/${path}?t=${crypto.randomUUID()}`)).status;

beforeAll(async () => {
  [owner, rival, mod] = await Promise.all(['g-sahip', 'g-rakip', 'g-mod'].map(user));
  await admin.from('profiles').update({ role: 'moderator' }).eq('id', mod.id);
  base = await ids();
}, 30000);

describe('sergi verisi', () => {
  it('setup içine metin dışında veri konamaz', async () => {
    const send = async (extra: object) => owner.db.rpc('submit_exhibit', { p: car({ ...base, ...extra }), p_photos: await photos(owner) });
    for (const x of [{ toString: 1, valueOf: 1 }, { a: 1 }, 5, null, ['x'], 'a'.repeat(601)]) expect((await send({ setup: { 'Dış Görünüm': [x] } })).error).toBeTruthy();
    expect((await send({ tags: Array(10).fill('Jant') })).error).toBeTruthy();
    expect((await send({ setup: { 'Dış Görünüm': ['Ön lip', 'Difüzör'] } })).error).toBeNull();
  });
  it('moderatör bakarken değişen sergi onaylanmaz', async () => {
    const id = await exhibit(owner);
    const seen = (await mod.db.from('exhibits').select('submitted_at').eq('id', id).single()).data!.submitted_at;
    expect((await owner.db.rpc('submit_exhibit', { p: car({ ...base, story: 'gizlice değişti' }), p_photos: await photos(owner), p_id: id })).error).toBeNull();
    expect((await mod.db.rpc('review_exhibit', { p_id: id, p_approve: true, p_seen: seen })).error?.message).toMatch(/değiştirdi/);
    expect((await mod.db.rpc('review_exhibit', { p_id: id, p_approve: true })).error).toBeTruthy();
    expect((await get(id)).status).toBe('pending');
    expect((await review(mod, id)).error).toBeNull();
    expect((await get(id)).status).toBe('approved');
  });
});

describe('oy', () => {
  it('tek hesap bir aracı 60 puandan fazla düşüremez ya da yükseltemez', async () => {
    const cars = await many(27), [down, up] = cars, v = await user('g-tek');
    for (const x of cars.slice(2, 16)) expect((await v.db.rpc('cast_vote', { p_winner: x, p_loser: down })).error).toBeNull();
    for (const x of cars.slice(16)) expect((await v.db.rpc('cast_vote', { p_winner: up, p_loser: x })).error).toBeNull();
    expect((await get(down)).rating).toBeGreaterThanOrEqual(940);
    expect((await get(down)).rating).toBeLessThan(1000);
    expect((await get(up)).rating).toBeLessThanOrEqual(1060);
    expect((await get(up)).rating).toBeGreaterThan(1000);
  }, 30000);
  it('hesap silinince oyları geri alınır, diğer oylar kalır', async () => {
    const [a, b] = await many(2), gone = await user('g-giden'), stays = await user('g-kalan');
    await stays.db.rpc('cast_vote', { p_winner: a, p_loser: b });
    const before = [await get(a), await get(b)];
    await gone.db.rpc('cast_vote', { p_winner: a, p_loser: b });
    expect(await get(a)).not.toEqual(before[0]);
    expect((await gone.db.rpc('delete_my_account')).error).toBeNull();
    expect([await get(a), await get(b)]).toEqual(before);
  });
});

describe('fotoğraflar', () => {
  it('kaldırılan serginin fotoğrafı herkese kapanır, geri açılınca döner', async () => {
    const id = await exhibit(rival); await review(mod, id);
    const files = (await admin.from('exhibit_photos').select('path, thumb').eq('exhibit_id', id)).data!.flatMap((f) => [f.path, f.thumb] as string[]);
    const move = (u: TestUser, from: string, to: string, f: string) => u.db.storage.from(from).move(f, f, { destinationBucket: to });
    expect(await http(files[0])).toBe(200);
    expect((await move(mod, 'photos', 'hidden-photos', files[0])).error).toBeTruthy(); // yayındayken taşınamaz
    expect((await mod.db.rpc('set_exhibit_hidden', { p_id: id, p_hidden: true })).error).toBeNull();
    expect((await move(owner, 'photos', 'hidden-photos', files[0])).error).toBeTruthy();
    for (const f of files) { expect((await move(mod, 'photos', 'hidden-photos', f)).error).toBeNull(); expect(await http(f)).not.toBe(200); }
    // Ziyaretçi, başka üye ve sahibi kapalı depodan geri çıkaramaz.
    for (const c of [anon(), owner.db]) expect((await c.storage.from('hidden-photos').download(files[0])).error).toBeTruthy();
    expect((await move(rival, 'hidden-photos', 'photos', files[0])).error).toBeTruthy();
    await rival.db.storage.from('hidden-photos').remove([files[0]]);
    expect((await mod.db.storage.from('hidden-photos').createSignedUrl(files[0], 60)).error).toBeNull();
    for (const f of files) expect((await move(mod, 'hidden-photos', 'photos', f)).error).toBeNull();
    expect((await mod.db.rpc('set_exhibit_hidden', { p_id: id, p_hidden: false })).error).toBeNull();
    expect(await http(files[0])).toBe(200);
  }, 30000);
  it('dosyaları duran hesap silinmez, dosyalar silinince silinir', async () => {
    const u = await user('g-dosya'), id = await exhibit(u);
    expect((await u.db.rpc('delete_my_account')).error?.message).toMatch(/Fotoğraf/);
    await u.db.rpc('delete_exhibit', { p_id: id }); await clean(u);
    expect((await u.db.rpc('delete_my_account')).error).toBeNull();
  });
});

describe('sınırlar ve adlar', () => {
  it('tek adresten görüntülenme ve bildirim şişirilemez', async () => {
    await admin.from('rate_hits').delete().neq('key', '');
    const [id] = await many(1), g = anon();
    await Promise.all(Array.from({ length: 50 }, () => g.rpc('add_view', { p_id: id })));
    expect((await get(id)).view_count).toBe(20);
    const r = []; for (let i = 0; i < 7; i++) r.push((await g.rpc('report_exhibit', { p_id: id, p_reason: 'Açık plaka' })).error);
    expect(r.filter((e) => !e)).toHaveLength(5);
    expect((await rival.db.rpc('report_exhibit', { p_id: id, p_reason: 'Açık plaka' })).error).toBeNull();
    for (const t of ['rate_hits', 'rate_salt']) for (const c of [g, rival.db]) expect((await c.from(t).select('*')).error).toBeTruthy();
    await admin.from('rate_hits').delete().neq('key', '');
  });
  it('üye GRID ekibi gibi görünemez', async () => {
    const set = (p: object) => rival.db.from('profiles').update(p).eq('id', rival.id);
    for (const p of [{ username: 'grid.moderator' }, { username: 'g.r_i.d' }, { display_name: 'GRİD Resmî' }, { display_name: 'Moderatör' }, { username: 'admin' }]) expect((await set(p)).error?.message).toMatch(/GRID ekibine/);
    expect((await set({ display_name: 'Batıkent Garajı' })).error).toBeNull();
  });
});
