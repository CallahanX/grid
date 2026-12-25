import { useState } from 'react';
import { Link } from 'react-router';
import { useApp, useLoad } from '../app.tsx';
import { Failed, Img, Loading, NeedLogin } from '../components/ui.tsx';
import { exhibits, hiddenUrls, isClosed, moveFiles } from '../lib/data.ts';
import { db, message, rpc } from '../lib/supabase.ts';
import { ago } from '../lib/text.ts';
import { REJECT_REASONS, title, type Exhibit } from '../lib/types.ts';

type Req = { id: number; instagram: string; code: string; updated_at: string; profiles: { username: string } };
type Rep = { id: number; exhibit_id: number; reason: string; note: string; created_at: string };
type Row = { name: string; n: number };
type Stats = { approved: number; pending: number; members: number; votes: number; votes_today: number; suspicious: number; districts: Row[]; areas: Row[]; concepts: Row[] };
type Act = (fn: () => Promise<unknown>, ok: string) => Promise<void>;
const name = (e: Exhibit) => title({ ...e.catalog, custom_model: e.custom_model, year: e.year, engine: e.engine });

export default function Admin() {
  const { ready, session, profile, moderator, toast, reloadLookups } = useApp();
  const [tab, setTab] = useState<'pending' | 'ig' | 'reports' | 'stats'>('pending');
  const page = useLoad(async () => {
    if (!moderator) return null;
    const [pending, ig, reports, hidden, stats] = await Promise.all([
      exhibits({ status: 'pending' }),
      db.from('verification_requests').select('id, instagram, code, updated_at, profiles(username)').eq('status', 'pending').order('updated_at'),
      db.from('reports').select('*').eq('open', true).order('created_at'),
      exhibits({ status: 'hidden' }),
      rpc<Stats>('admin_stats'),
    ]);
    const list = (reports.data ?? []) as Rep[];
    const cars = new Map((await Promise.all([...new Set(list.map((r) => r.exhibit_id))].map((id) => exhibits({ id })))).flat().map((e) => [e.id, e]));
    return { pending, urls: await hiddenUrls(hidden), ig: (ig.data ?? []) as unknown as Req[], reports: list, cars, hidden, stats };
  }, [moderator]);
  if (!ready || (session && !profile)) return <Loading />;
  if (!session) return <NeedLogin why="Bu sayfa moderatörlere açık." />;
  if (!moderator) return <div className="wrap narrow stack"><h1>Bu sayfa moderatörlere açık</h1><Link className="link" to="/">Ana sayfaya dön</Link></div>;
  if (page.error) return <div className="wrap"><Failed text={page.error} retry={page.reload} /></div>;
  if (!page.data) return <Loading />;
  const { pending, ig, reports, cars, hidden, urls, stats } = page.data;
  const act: Act = async (fn, ok) => { try { await fn(); toast(ok); reloadLookups(); } catch (e) { toast(message(e)); } page.reload(); };
  // Önce sergi gizlenir, sonra dosyalar taşınır. Taşıma yarım kalırsa “Kaldırılan sergiler” altında yeniden denenir.
  const hide = async (id: number, p_reason: string) => { await rpc('set_exhibit_hidden', { p_id: id, p_hidden: true, p_reason }); const e = cars.get(id); if (e) await moveFiles(e, true); };
  const unhide = async (e: Exhibit) => { await moveFiles(e, false); await rpc('set_exhibit_hidden', { p_id: e.id, p_hidden: false }); };
  const bars = (rows: Row[]) => rows.map((r) => <div className="bar" key={r.name}><span>{r.name}</span><i style={{ width: `${(100 * r.n) / rows[0].n}%` }} /><b>{r.n}</b></div>);

  return (
    <div className="wrap mid stack">
      <div className="row between"><h1>Moderatör paneli</h1><button className="btn alt" onClick={page.reload}>Yenile</button></div>
      <div className="segments">{([['pending', `Bekleyen sergiler (${pending.length})`], ['ig', `Instagram (${ig.length})`], ['reports', `Raporlar (${reports.length})`], ['stats', 'İstatistik']] as const).map(([k, t]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{t}</button>)}</div>

      {tab === 'pending' && (pending.length ? pending.map((e) => <Review key={e.id} e={e} act={act} />) : <div className="empty"><h2>Bekleyen sergi yok</h2></div>)}

      {tab === 'ig' && (ig.length ? ig.map((r) => <article key={r.id} className="panel row between"><div><h3><a className="link" href={`https://www.instagram.com/${r.instagram}/`} target="_blank" rel="noopener noreferrer">@{r.instagram}</a></h3><span className="soft">Garaj: {r.profiles.username} · Biyografide aranacak kod: </span><b>{r.code}</b></div>
        <div className="row"><button className="btn" onClick={() => act(() => rpc('review_verification', { p_id: r.id, p_approve: true }), 'Rozet verildi.')}>Onayla</button><button className="btn alt" onClick={() => act(() => rpc('review_verification', { p_id: r.id, p_approve: false }), 'Talep reddedildi.')}>Reddet</button></div></article>) : <div className="empty"><h2>Bekleyen talep yok</h2></div>)}

      {tab === 'reports' && <>
        {reports.length ? reports.map((r) => { const e = cars.get(r.exhibit_id); return <article key={r.id} className="panel stack small"><div className="row between"><h3>{e ? name(e) : 'Sergi'}</h3><span className="state no">{r.reason}</span></div>{r.note && <p>“{r.note}”</p>}
          {e && <div className="photos">{e.exhibit_photos.map((p) => <Img key={p.path} path={p.thumb} alt={p.angle} />)}</div>}
          <div className="row"><Link className="btn alt" to={`/sergi/${r.exhibit_id}`}>İncele</Link><button className="btn" onClick={() => act(() => hide(r.exhibit_id, r.reason), 'Sergi yayından kalktı, fotoğrafları kapandı.')}>Yayından kaldır</button><button className="link" onClick={() => act(() => rpc('close_report', { p_id: r.id }), 'Rapor kapandı.')}>Sorun yok, kapat</button></div></article>; }) : <div className="empty"><h2>Açık rapor yok</h2></div>}
        {hidden.length > 0 && <><h2>Kaldırılan sergiler</h2><div className="list">{hidden.map((e) => <div key={e.id}><div className="frame">{urls.get(e.exhibit_photos[0]?.thumb) ? <img src={urls.get(e.exhibit_photos[0].thumb)} alt="" loading="lazy" /> : <span className="noimg" />}</div><div><h3>{name(e)}</h3><span className="soft sm">{e.reject_reason}</span></div><div className="row tight">{!isClosed(e, urls) && <button className="btn" onClick={() => act(() => moveFiles(e, true), 'Fotoğraflar kapandı.')}>Fotoğrafları kapat</button>}<button className="link" onClick={() => act(() => unhide(e), 'Sergi yeniden yayında.')}>Geri aç</button></div></div>)}</div></>}
      </>}

      {tab === 'stats' && <>
        <div className="stats">{([['Yayındaki sergi', stats.approved], ['Onay bekleyen', stats.pending], ['Üye', stats.members], ['Toplam oy', stats.votes], ['Son 24 saatte oy', stats.votes_today], ['Şüpheli oy', stats.suspicious]] as const).map(([k, v]) => <div className="panel" key={k}><b>{v.toLocaleString('tr')}</b>{k}</div>)}</div>
        {stats.approved > 0 && ([['En aktif ilçeler', stats.districts], ['En aktif semtler', stats.areas], ['Konseptler', stats.concepts]] as const).map(([t, r]) => <section key={t} className="panel stack small"><h2>{t}</h2>{bars(r)}</section>)}
      </>}
    </div>
  );
}

function Review({ e, act }: { e: Exhibit; act: Act }) {
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const decide = async (p_approve: boolean, p_reason?: string) => { setBusy(true); await act(() => rpc('review_exhibit', { p_id: e.id, p_approve, p_reason, p_seen: e.submitted_at }), p_approve ? 'Yayında. Vitrine ve düellolara girdi.' : 'Sahibine sebebiyle bildirildi.'); setBusy(false); };
  return (
    <article className="panel stack">
      <div className="row between"><h2>{name(e)}</h2><span className="state">{ago(e.submitted_at)}</span></div>
      <div className="photos">{e.exhibit_photos.map((p) => <figure key={p.path}><Img path={p.path} alt={p.angle} /><figcaption className="sm">{p.angle}</figcaption></figure>)}</div>
      <div className="row">{e.exhibit_photos.map((p, i) => <div className="cover" key={p.thumb}><Img path={p.thumb} alt={i ? `${i + 1}. küçük fotoğraf` : 'Kartta görünecek kapak'} /></div>)}<span className="soft sm">Küçük hâlleri. İlki kartta görünecek kapak. Büyükleriyle aynı olmalılar.</span></div>
      <p>{e.profiles?.username} · {e.locations.district} / {e.locations.area} · {e.concept} · {e.engine} · {e.fuel} · {e.color}{e.nickname && ` · “${e.nickname}”`}</p>
      {e.tags.length > 0 && <p className="sm">{e.tags.join(' • ')}</p>}
      {Object.entries(e.setup).map(([g, l]) => <p className="sm" key={g}><b>{g}:</b> {l?.join(', ')}</p>)}
      {e.story && <p className="story">{e.story}</p>}
      {rejecting ? <fieldset className="stack small"><legend>Reddetme sebebi</legend><div className="row">{REJECT_REASONS.map((r) => <button key={r} className="btn alt" disabled={busy} onClick={() => decide(false, r)}>{r}</button>)}<button className="link" onClick={() => setRejecting(false)}>Vazgeç</button></div></fieldset>
        : <div className="row"><button className="btn" disabled={busy} onClick={() => decide(true)}>Onayla ve yayına al</button><button className="btn alt" disabled={busy} onClick={() => setRejecting(true)}>Reddet</button></div>}
    </article>
  );
}
