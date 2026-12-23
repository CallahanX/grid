import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useApp, useLoad } from '../app.tsx';
import { AreaSelect } from '../components/AreaSelect.tsx';
import { Dialog, ExhibitCard, Failed, Img, Loading, NeedLogin, Verified } from '../components/ui.tsx';
import { cardsByIds, exhibits, removeFiles } from '../lib/data.ts';
import { db, message, rpc } from '../lib/supabase.ts';
import { title, type Exhibit, type Profile, type Status } from '../lib/types.ts';

const STATUS: Record<Status, [string, string]> = { pending: ['Onay bekliyor', ''], approved: ['Yayında', 'ok'], rejected: ['Reddedildi', 'no'], hidden: ['Moderatör kaldırdı', 'no'], withdrawn: ['Yayından kaldırdın', ''] };
type Note = { id: number; body: string; read: boolean; exhibit_id: number | null; created_at: string };
type Verification = { code: string; status: 'draft' | 'pending' | 'approved' | 'rejected' };

export default function Garage() {
  const { ready, session, profile, moderator, refresh, toast } = useApp();
  const uid = session?.user.id;
  const [edit, setEdit] = useState(false);
  const [remove, setRemove] = useState<Exhibit | 'account' | null>(null);
  const page = useLoad(async () => {
    if (!uid) return null;
    const [mine, notes, follows, votes, ver] = await Promise.all([
      exhibits({ owner: uid }),
      db.from('notifications').select('*').order('created_at', { ascending: false }).limit(20),
      db.from('follows').select('exhibit_id').order('created_at', { ascending: false }).limit(50),
      db.from('votes').select('winner_id', { count: 'exact' }).eq('voter_id', uid).order('created_at', { ascending: false }).limit(6),
      db.from('verification_requests').select('code, status').eq('user_id', uid).maybeSingle(),
    ]);
    const [followed, voted] = await Promise.all([cardsByIds((follows.data ?? []).map((x) => x.exhibit_id)), cardsByIds([...new Set((votes.data ?? []).map((x) => x.winner_id as number))])]);
    return { mine, notes: (notes.data ?? []) as Note[], followed, voted, votes: votes.count ?? 0, ver: ver.data as Verification | null };
  }, [uid]);
  // Bildirimler görüldükten sonra okundu sayılır.
  useEffect(() => {
    const ids = page.data?.notes.filter((n) => !n.read).map((n) => n.id) ?? [];
    if (ids.length) void db.from('notifications').update({ read: true }).in('id', ids).then(() => refresh());
  }, [page.data, refresh]);

  if (!ready) return <Loading />;
  if (!session) return <NeedLogin why="Garajında sergilerin, bildirimlerin ve takip ettiklerin durur." />;
  if (page.error) return <div className="wrap"><Failed text={page.error} retry={page.reload} /></div>;
  if (!page.data || !profile) return <Loading />;
  const { mine, notes, followed, voted, votes, ver } = page.data;

  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); page.reload(); await refresh(); } catch (e) { toast(message(e)); } };
  async function confirmRemove() {
    const what = remove; setRemove(null);
    if (what === 'account') {
      try {
        const files: string[] = [];
        for (const e of mine) files.push(...(await rpc<string[]>('delete_exhibit', { p_id: e.id })));
        await removeFiles(files);
        await rpc('delete_my_account');
        await db.auth.signOut({ scope: 'local' });
        toast('Hesabın ve sergilerin silindi.');
      } catch (e) { toast(message(e)); page.reload(); }
    } else if (what) await act(async () => removeFiles(await rpc<string[]>('delete_exhibit', { p_id: what.id })), 'Sergi silindi.');
  }

  return (
    <div className="wrap mid stack big">
      <div className="row between"><div><h1>{profile.display_name || profile.username}</h1><div className="row"><span className="soft">@{profile.username}</span>{profile.verified && <Verified />}<span className="soft">{votes} oy verdin</span></div></div>
        <div className="row"><button className="btn alt" onClick={() => setEdit(true)}>Profili düzenle</button><Link className="btn alt" to={`/garaj/${profile.username}`}>Garajı gör</Link></div></div>
      {moderator && <Link className="btn" to="/yonetim">Moderatör paneli</Link>}
      {!profile.location_id && <div className="panel stack small"><h3>Garajını tamamla</h3><p>Adını, semtini ve Instagram’ını ekle; sergilerinde bunlar görünür.</p><button className="btn self" onClick={() => setEdit(true)}>Profili düzenle</button></div>}

      <section className="stack"><div className="row between"><h2>Sergilerim</h2><Link className="btn" to="/sergi-ac">Sergi Aç</Link></div>
        {mine.length ? <div className="list">{mine.map((e) => {
          const v = { ...e.catalog, custom_model: e.custom_model, year: e.year, engine: e.engine }, [t, cls] = STATUS[e.status];
          return <div key={e.id} className="mine"><div className="frame"><Img path={e.exhibit_photos[0]?.thumb ?? null} alt="" /></div>
            <div className="stack tiny-gap"><h3>{e.status === 'approved' ? <Link to={`/sergi/${e.id}`}>{title(v)}</Link> : title(v)}</h3><span><span className={`state ${cls}`}>{t}</span></span>
              {e.status === 'pending' && <span className="soft sm">En geç 24 saat içinde bakılır.</span>}
              {e.reject_reason && <span className="sm">Sebep: {e.reject_reason}.{e.status === 'rejected' && ' Düzeltip yeniden gönderebilirsin.'}</span>}
              <div className="row tight">{e.status !== 'hidden' && <Link className="link" to={`/sergi-duzenle/${e.id}`}>{e.status === 'withdrawn' ? 'Yeniden aç' : 'Düzenle'}</Link>}
                {e.status === 'approved' && <button className="link" onClick={() => act(() => rpc('withdraw_exhibit', { p_id: e.id }), 'Sergi yayından kalktı.')}>Yayından kaldır</button>}
                <button className="link" onClick={() => setRemove(e)}>Sil</button></div></div></div>;
        })}</div> : <div className="empty"><h3>Henüz sergin yok</h3><p>3 fotoğraf ve birkaç bilgi yeter.</p></div>}</section>

      <section className="stack"><h2>Bildirimler</h2>{notes.length ? <ul className="notes">{notes.map((n) => <li key={n.id} className={n.read ? '' : 'new'}><span>{n.body}</span><time className="soft sm" dateTime={n.created_at}>{new Date(n.created_at).toLocaleString('tr', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></li>)}</ul> : <p className="soft">Bildirimin yok.</p>}</section>
      <Badge profile={profile} ver={ver} act={act} openProfile={() => setEdit(true)} />
      <section className="stack"><h2>Takip ettiklerim</h2>{followed.length ? <div className="grid">{followed.map((c) => <ExhibitCard key={c.id} c={c} />)}</div> : <p className="soft">Beğendiğin sergide “Takip et”e dokun, burada dursun.</p>}</section>
      {voted.length > 0 && <section className="stack"><h2>Son oy verdiklerim</h2><div className="grid">{voted.map((c) => <ExhibitCard key={c.id} c={c} />)}</div></section>}
      <div className="row between"><button className="btn alt" onClick={() => db.auth.signOut({ scope: 'local' })}>Çıkış yap</button><button className="link" onClick={() => setRemove('account')}>Hesabımı sil</button></div>

      {edit && <EditProfile p={profile} onClose={() => setEdit(false)} onSaved={async () => { setEdit(false); toast('Profilin güncellendi.'); page.reload(); await refresh(); }} />}
      {remove && <Dialog name={remove === 'account' ? 'Hesabını sil' : 'Sergiyi sil'} onClose={() => setRemove(null)} footer={<button className="btn full-w" onClick={confirmRemove}>Evet, kalıcı olarak sil</button>}>
        <p>{remove === 'account' ? 'Profilin, sergilerin, fotoğrafların ve oyların silinir. Bu işlem geri alınamaz.' : 'Sergi, puanı ve fotoğraflarıyla birlikte silinir. Geçici olarak kapatmak istersen “Yayından kaldır”ı kullan.'}</p></Dialog>}
    </div>
  );
}

function Badge({ profile, ver, act, openProfile }: { profile: Profile; ver: Verification | null; act: (fn: () => Promise<unknown>, ok: string) => Promise<void>; openProfile: () => void }) {
  if (profile.verified) return null;
  return (
    <section className="panel stack"><h2>Onaylı Garaj rozeti</h2>
      {!profile.instagram ? <><p>Rozet için önce profiline Instagram adını ekle.</p><button className="btn alt self" onClick={openProfile}>Instagram ekle</button></>
        : ver?.status === 'pending' ? <p>Talebin sırada. Onaylanana kadar <b>{ver.code}</b> kodu @{profile.instagram} biyografisinde kalsın.</p>
        : ver?.status === 'draft' ? <><p>@{profile.instagram} biyografine bu kodu ekle, sonra talebi gönder. Onaydan sonra silebilirsin.</p><b className="huge">{ver.code}</b><button className="btn self" onClick={() => act(() => rpc('send_verification'), 'Talebin moderatöre gitti.')}>Doğrulama talebi gönder</button></>
        : <><p>{ver?.status === 'rejected' ? 'Son talebin onaylanmadı. Yeni kod alıp yeniden deneyebilirsin.' : `@${profile.instagram} hesabının sana ait olduğunu bir kodla gösterirsin. Şifre istemeyiz.`}</p><button className="btn alt self" onClick={() => act(() => rpc('start_verification'), 'Kodun hazır.')}>Kod al</button></>}
    </section>
  );
}

function EditProfile({ p, onClose, onSaved }: { p: Profile; onClose: () => void; onSaved: () => void }) {
  const { toast } = useApp();
  const [v, set] = useState({ username: p.username, display_name: p.display_name, instagram: p.instagram ?? '', location_id: p.location_id });
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true);
    const instagram = v.instagram.trim().replace(/^.*instagram\.com\//i, '').replace(/^@/, '').replace(/[/?].*$/, '') || null;
    const { error } = await db.from('profiles').update({ username: v.username, display_name: v.display_name.trim(), location_id: v.location_id, instagram }).eq('id', p.id);
    setBusy(false);
    if (error) toast(message(error)); else onSaved();
  }
  return (
    <Dialog name="Profili düzenle" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="field">Görünen ad<input value={v.display_name} maxLength={40} onChange={(e) => set({ ...v, display_name: e.target.value })} /></label>
        <label className="field">Kullanıcı adı<input value={v.username} required minLength={3} maxLength={24} pattern="[a-z0-9][a-z0-9._]{2,23}" autoCapitalize="none" onChange={(e) => set({ ...v, username: e.target.value.toLowerCase() })} /><small>Küçük harf, rakam, nokta ve alt çizgi.</small></label>
        <AreaSelect value={v.location_id} onChange={(location_id) => set({ ...v, location_id })} />
        <label className="field">Instagram<input value={v.instagram} autoCapitalize="none" placeholder="kullanici_adi" onChange={(e) => set({ ...v, instagram: e.target.value })} />{p.verified && <small>Değiştirirsen Onaylı Garaj rozeti düşer.</small>}</label>
        <button className="btn" disabled={busy}>Kaydet</button>
      </form>
    </Dialog>
  );
}
