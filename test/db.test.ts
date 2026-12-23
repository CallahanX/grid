import { beforeAll, describe, expect, it } from 'vitest';
import { admin, anon, car, exhibit, ids, photos, user, type TestUser } from './helpers';

let owner: TestUser, other: TestUser, voter: TestUser, mod: TestUser;
let a: number, b: number;
const status = async (id: number) => (await admin.from('exhibits').select('status,rating,vote_count').eq('id', id).single()).data!;

beforeAll(async () => {
  [owner, other, voter, mod] = await Promise.all(['owner', 'other', 'voter', 'mod'].map(user));
  const { error } = await admin.from('profiles').update({ role: 'moderator' }).eq('id', mod.id);
  if (error) throw error;
  a = await exhibit(owner);
  b = await exhibit(other);
}, 30000);

describe('yayın ve moderasyon', () => {
  it('yeni sergi onay bekler, ziyaretçiye görünmez', async () => {
    expect((await status(a)).status).toBe('pending');
    expect((await anon().from('exhibits').select('id').eq('id', a)).data).toEqual([]);
    expect((await anon().from('exhibit_photos').select('id').eq('exhibit_id', a)).data).toEqual([]);
    expect((await owner.db.from('exhibits').select('id').eq('id', a)).data).toHaveLength(1);
  });
  it('sahibi sergisini kendisi onaylayamaz', async () => {
    expect((await owner.db.from('exhibits').update({ status: 'approved' }).eq('id', a)).error).toBeTruthy();
    expect((await owner.db.rpc('review_exhibit', { p_id: a, p_approve: true })).error?.message).toMatch(/moderatör/);
    expect((await anon().rpc('review_exhibit', { p_id: a, p_approve: true })).error).toBeTruthy();
    expect((await status(a)).status).toBe('pending');
  });
  it('kimse kendini moderatör ya da onaylı garaj yapamaz', async () => {
    expect((await owner.db.from('profiles').update({ role: 'moderator' }).eq('id', owner.id)).error).toBeTruthy();
    expect((await owner.db.from('profiles').update({ verified: true }).eq('id', owner.id)).error).toBeTruthy();
    expect((await owner.db.from('profiles').select('role').eq('id', mod.id)).error).toBeTruthy();
  });
  it('sebepsiz ret olmaz, sebepli ret sahibine bildirilir', async () => {
    const id = await exhibit(owner);
    expect((await mod.db.rpc('review_exhibit', { p_id: id, p_approve: false })).error).toBeTruthy();
    expect((await mod.db.rpc('review_exhibit', { p_id: id, p_approve: false, p_reason: 'Plaka açık' })).error).toBeNull();
    const n = await owner.db.from('notifications').select('body').eq('exhibit_id', id);
    expect(n.data?.[0].body).toContain('Plaka açık');
    expect((await other.db.from('notifications').select('body').eq('exhibit_id', id)).data).toEqual([]);
  });
  it('onaylanan sergi hemen vitrinde ve sıralamada', async () => {
    for (const id of [a, b]) expect((await mod.db.rpc('review_exhibit', { p_id: id, p_approve: true })).error).toBeNull();
    const c = await anon().from('exhibit_cards').select('*').eq('id', a).single();
    expect(c.data).toMatchObject({ brand: 'BMW', model: 'E36', area: 'Batıkent', rating: 1000 });
    expect(c.data.cover).toContain(owner.id);
    expect(c.data.rank_city).toBeGreaterThan(0);
  });
  it('Türkçe karakterli arama bulur', async () => {
    const r = await anon().from('exhibit_cards').select('id').eq('id', a).ilike('search_text', '%batikent%');
    expect(r.data).toHaveLength(1);
  });
});

describe('sergi kuralları', () => {
  it('beyan, fotoğraf sayısı ve başkasının fotoğrafı denetlenir', async () => {
    const base = await ids(), mine = await photos(owner), theirs = await photos(other);
    const send = (p: object, f: object[]) => owner.db.rpc('submit_exhibit', { p: car({ ...base, ...p }), p_photos: f });
    expect((await send({ declared: false }, mine)).error?.message).toMatch(/beyan/);
    expect((await send({}, mine.slice(0, 2))).error?.message).toMatch(/3 ile 5/);
    expect((await send({}, theirs)).error).toBeTruthy();
    expect((await send({}, [mine[0], mine[0], mine[0]])).error).toBeTruthy();
    expect((await send({ tags: ['<b>'] }, mine)).error).toBeTruthy();
    expect((await send({ setup: { Hile: ['x'] } }, mine)).error).toBeTruthy();
  });
  it('onaylı serginin fotoğrafı değiştirilemez', async () => {
    const f = (await owner.db.from('exhibit_photos').select('path').eq('exhibit_id', a)).data![0].path;
    await owner.db.storage.from('photos').remove([f]);
    expect((await owner.db.storage.from('photos').upload(f, Buffer.from('x'), { contentType: 'image/jpeg', upsert: true })).error).toBeTruthy();
    expect((await admin.storage.from('photos').download(f)).error).toBeNull();
  });
  it('düzenlenen sergi yeniden onaya düşer, başkası düzenleyemez', async () => {
    const id = await exhibit(owner);
    await mod.db.rpc('review_exhibit', { p_id: id, p_approve: true });
    const p = car({ ...(await ids()), color: 'Yeşil' });
    expect((await other.db.rpc('submit_exhibit', { p, p_photos: await photos(other), p_id: id })).error).toBeTruthy();
    expect((await owner.db.rpc('submit_exhibit', { p, p_photos: await photos(owner), p_id: id })).error).toBeNull();
    expect((await status(id)).status).toBe('pending');
    expect((await other.db.rpc('delete_exhibit', { p_id: id })).error).toBeTruthy();
    expect((await owner.db.rpc('delete_exhibit', { p_id: id })).data).toHaveLength(6);
  });
});

describe('oylama', () => {
  it('ziyaretçi ve araç sahibi oy veremez, doğrudan yazılamaz', async () => {
    expect((await anon().rpc('cast_vote', { p_winner: a, p_loser: b })).error).toBeTruthy();
    expect((await owner.db.rpc('cast_vote', { p_winner: a, p_loser: b })).error?.message).toMatch(/Kendi/);
    expect((await voter.db.from('votes').insert({ voter_id: voter.id, winner_id: a, loser_id: b })).error).toBeTruthy();
  });
  it('oy puanı ELO ile değiştirir ve toplamı korur', async () => {
    const r = await voter.db.rpc('cast_vote', { p_winner: a, p_loser: b });
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({ percent: 100, total: 1, delta: 12, winner_rating: 1012, loser_rating: 988 });
    expect((await status(a)).rating + (await status(b)).rating).toBe(2000);
  });
  it('aynı eşleşmeye ters yönden de ikinci oy verilemez', async () => {
    expect((await voter.db.rpc('cast_vote', { p_winner: b, p_loser: a })).error?.message).toMatch(/zaten/);
  });
  it('aynı anda gelen oylar puanı bozmaz', async () => {
    const vs = await Promise.all(Array.from({ length: 8 }, (_, i) => user('kalabalik' + i)));
    const rs = await Promise.all(vs.map((v, i) => v.db.rpc('cast_vote', i % 2 ? { p_winner: a, p_loser: b } : { p_winner: b, p_loser: a })));
    expect(rs.filter((r) => r.error)).toEqual([]);
    const [x, y] = [await status(a), await status(b)];
    expect(x.rating + y.rating).toBe(2000);
    expect(x.vote_count).toBe(9);
  }, 20000);
  it('düello eşleşmesi oy verilen ve görülen çifti tekrar etmez', async () => {
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      const { data } = await voter.db.rpc('next_duel', { p_seen: seen });
      if (!data?.length) break;
      const k = [data[0].a_id, data[0].b_id].sort((m: number, n: number) => m - n);
      expect(k).not.toEqual([a, b].sort((m, n) => m - n));
      expect(seen).not.toContain(k.join('-'));
      seen.push(k.join('-'));
    }
    const mine = await owner.db.rpc('next_duel', { p_seen: [] });
    if (mine.data?.length) expect([mine.data[0].a_id, mine.data[0].b_id]).not.toContain(a);
  });
  it('dakikada 30 oydan sonrası durur', async () => {
    const v = await user('hizli');
    const { data: ex } = await admin.from('exhibits').select('id').limit(1000);
    const pairs: object[] = [];
    // 30 ayrı eşleşme için yeterli sergi olsun.
    const extra = await admin.from('exhibits').insert(Array.from({ length: Math.max(0, 9 - ex!.length) + 3 }, () => ({ owner_id: other.id, ...idsCache, concept: 'Alman', year: 2000, engine: 'x', fuel: 'Benzin', color: 'xx', status: 'withdrawn' }))).select('id');
    const all = [...ex!, ...(extra.data ?? [])].map((x) => x.id as number);
    for (let i = 0; i < all.length && pairs.length < 30; i++) for (let j = i + 1; j < all.length && pairs.length < 30; j++)
      if (!(all[i] === Math.min(a, b) && all[j] === Math.max(a, b)) && !(all[i] === Math.max(a, b) && all[j] === Math.min(a, b))) pairs.push({ voter_id: v.id, winner_id: all[i], loser_id: all[j] });
    const ins = await admin.from('votes').insert(pairs);
    expect(ins.error).toBeNull();
    expect(pairs).toHaveLength(30);
    expect((await v.db.rpc('cast_vote', { p_winner: b, p_loser: a })).error?.message).toMatch(/hızlı/);
    await admin.from('exhibits').delete().in('id', (extra.data ?? []).map((x) => x.id));
  });
});
let idsCache: Awaited<ReturnType<typeof ids>>;
beforeAll(async () => { idsCache = await ids(); });

describe('rozet, bildirim ve hesap', () => {
  it('kod al, gönder, onayla; Instagram değişince rozet düşer', async () => {
    expect((await voter.db.rpc('start_verification')).error?.message).toMatch(/Instagram/);
    expect((await voter.db.from('profiles').update({ instagram: 'ornek.garaj' }).eq('id', voter.id)).error).toBeNull();
    const code = (await voter.db.rpc('start_verification')).data as string;
    expect(code).toMatch(/^GRID-\d{4}$/);
    expect((await voter.db.rpc('start_verification')).data).toBe(code);
    expect((await voter.db.rpc('send_verification')).error).toBeNull();
    const r = await mod.db.from('verification_requests').select('id').eq('user_id', voter.id).single();
    expect((await voter.db.rpc('review_verification', { p_id: r.data!.id, p_approve: true })).error).toBeTruthy();
    expect((await mod.db.rpc('review_verification', { p_id: r.data!.id, p_approve: true })).error).toBeNull();
    const v = async () => (await anon().from('profiles').select('verified').eq('id', voter.id).single()).data!.verified;
    expect(await v()).toBe(true);
    await voter.db.from('profiles').update({ instagram: 'baska.garaj' }).eq('id', voter.id);
    expect(await v()).toBe(false);
  });
  it('ziyaretçi bildirir, moderatör gizler', async () => {
    const id = await exhibit(owner);
    await mod.db.rpc('review_exhibit', { p_id: id, p_approve: true });
    expect((await anon().rpc('report_exhibit', { p_id: id, p_reason: 'Açık plaka' })).error).toBeNull();
    expect((await voter.db.from('reports').select('id')).data).toEqual([]);
    expect((await mod.db.from('reports').select('id').eq('exhibit_id', id)).data).toHaveLength(1);
    expect((await mod.db.rpc('set_exhibit_hidden', { p_id: id, p_hidden: true })).error).toBeNull();
    expect((await anon().from('exhibit_cards').select('id').eq('id', id)).data).toEqual([]);
    expect((await owner.db.rpc('submit_exhibit', { p: car(await ids()), p_photos: await photos(owner), p_id: id })).error).toBeTruthy();
  });
  it('istatistik yalnızca moderatöre açık', async () => {
    expect((await voter.db.rpc('admin_stats')).error).toBeTruthy();
    expect((await mod.db.rpc('admin_stats')).data.approved).toBeGreaterThan(0);
  });
  it('hesap silinince sergileri de gider', async () => {
    const u = await user('silinecek'), id = await exhibit(u);
    expect((await u.db.rpc('delete_my_account')).error).toBeNull();
    expect((await admin.from('exhibits').select('id').eq('id', id)).data).toEqual([]);
  });
});
