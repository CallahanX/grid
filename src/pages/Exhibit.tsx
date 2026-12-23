import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useApp, useLoad } from '../app.tsx';
import { Dialog, ExhibitCard, Failed, Img, Loading, Verified } from '../components/ui.tsx';
import { cardsByIds, cardsOf, photosOf } from '../lib/data.ts';
import { storyImage } from '../lib/story.ts';
import { db, message, rpc } from '../lib/supabase.ts';
import { filterUrl } from '../lib/useFilters.ts';
import { RANK_MIN, REPORT_REASONS, SETUP_GROUPS, title, type Card, type Photo } from '../lib/types.ts';

export function ExhibitPage() {
  const id = Number(useParams().id);
  const page = useLoad(async () => {
    if (!Number.isInteger(id)) return { card: null, photos: [], others: [] };
    const [[card], photos] = await Promise.all([cardsByIds([id]), photosOf(id)]);
    return { card: card ?? null, photos, others: card ? (await cardsOf(card.username)).filter((c) => c.id !== id) : [] };
  }, [id]);
  useEffect(() => {
    const k = `grid-gorulen-${id}`;
    try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch { return; }
    void rpc('add_view', { p_id: id }).catch(() => {});
  }, [id]);
  if (page.error) return <div className="wrap"><Failed text={page.error} retry={page.reload} /></div>;
  if (!page.data) return <Loading />;
  const { card: c, photos, others } = page.data;
  if (!c) return <div className="wrap narrow stack"><h1>Bu sergi yayında değil</h1><p>Sahibi kaldırmış ya da düzenlemesi onay bekliyor olabilir.</p><Link className="btn" to="/sergiler">Sergilere dön</Link></div>;
  return <View key={c.id} c={c} photos={photos} others={others} />;
}

function View({ c, photos, others }: { c: Card; photos: Photo[]; others: Card[] }) {
  const { session, toast } = useApp();
  const go = useNavigate();
  const gallery = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [dialog, setDialog] = useState<'' | 'share' | 'report'>('');
  const follow = useLoad(async () => session ? Boolean((await db.from('follows').select('exhibit_id').eq('exhibit_id', c.id).maybeSingle()).data) : false, [c.id, session?.user.id]);
  const mine = session?.user.id === c.owner_id;
  const jump = (i: number) => { const g = gallery.current!; g.scrollTo({ left: g.clientWidth * i }); };
  async function toggle() {
    if (!session) return go(`/giris?don=/sergi/${c.id}`);
    const { error } = follow.data
      ? await db.from('follows').delete().eq('exhibit_id', c.id).eq('user_id', session.user.id)
      : await db.from('follows').insert({ exhibit_id: c.id, user_id: session.user.id });
    if (error) toast(message(error));
    follow.reload();
  }
  const facts: [string, string | number][] = [['Marka', c.brand === 'Diğer' ? c.custom_model! : c.brand], ...(c.brand === 'Diğer' ? [] : [['Seri', c.series], ['Kasa / model', c.model]] as [string, string][]), ['Yıl', c.year], ['Motor / paket', c.engine], ['Yakıt', c.fuel], ['Renk', c.color], ['Bölge', `${c.district} / ${c.area}`], ['Konsept', c.concept]];
  const ranks: [string, number, number][] = [[`${c.area} (${c.district})`, c.rank_area, c.total_area], [c.district, c.rank_district, c.total_district], [c.concept, c.rank_concept, c.total_concept], ...(c.brand === 'Diğer' ? [] : [[c.model, c.rank_model, c.total_model] as [string, number, number]]), [`${c.city} genel`, c.rank_city, c.total_city]];
  const setup = SETUP_GROUPS.filter((g) => c.setup[g]?.length);

  return (
    <div className="wrap detail-page">
      <nav className="crumbs" aria-label="Gezinme yolu"><Link to="/sergiler">Sergiler</Link> › <Link to={filterUrl({ district: c.district })}>{c.district}</Link> › <Link to={filterUrl({ district: c.district, area: c.area })}>{c.area}</Link>{c.brand !== 'Diğer' && <> › <Link to={filterUrl({ type: c.type, brand: c.brand })}>{c.brand}</Link> › <Link to={filterUrl({ type: c.type, brand: c.brand, series: c.series, model: c.model })}>{c.model}</Link></>}</nav>
      <div className="detail">
        <div className="stack big">
          <div className="stack small">
            <div className="gallery" ref={gallery} tabIndex={0} role="group" aria-label="Fotoğraflar">{photos.map((p, i) => <button key={p.path} onClick={() => setZoom(i)} aria-label={`${p.angle}, büyüt`}><Img path={p.path} alt={`${title(c)}, ${p.angle}`} eager={i === 0} /><span>{i + 1}/{photos.length} · {p.angle}</span></button>)}</div>
            <div className="thumbs">{photos.map((p, i) => <button key={p.path} onClick={() => jump(i)} aria-label={`${i + 1}. fotoğrafa geç`}><Img path={p.thumb} alt="" /></button>)}</div>
          </div>
          <div className="stack small"><h1>{title(c)}</h1>{c.nickname && <p className="nick">“{c.nickname}”</p>}<div className="row"><span className="chip">{c.concept}</span><span className="soft">{c.district} / {c.area}</span></div></div>
          <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {(c.tags.length > 0 || setup.length > 0) && <section className="stack"><h2>Setup ve yapılan işlemler</h2>
            {c.tags.length > 0 && <div className="row tight">{c.tags.map((t) => <span className="chip" key={t}>{t}</span>)}</div>}
            {setup.length > 0 && <div className="setup">{setup.map((g) => <div key={g}><h3>{g}</h3><ul>{c.setup[g]!.map((x, i) => <li key={i}>{x}</li>)}</ul></div>)}</div>}</section>}
          {c.story && <section className="stack"><h2>Aracın hikayesi</h2><p className="story">{c.story}</p></section>}
        </div>
        <aside className="stack">
          <div className="scorecard"><h2>Grid Karnesi</h2>
            <div className="row between end"><div><b className="huge">{c.rating}</b><br />Grid puanı</div><div className="right"><b>{c.vote_count}</b> oy<br />{c.vote_count > 0 ? <><b>%{Math.round((100 * c.win_count) / c.vote_count)}</b> düello kazanma</> : 'Henüz düello yok'}</div></div>
            <ol>{ranks.map(([n, r, t]) => <li key={n}><span>{n}</span>{t >= RANK_MIN ? <b>P{r}</b> : <span className="sm">{RANK_MIN} sergide açılır ({t}/{RANK_MIN})</span>}</li>)}</ol></div>
          <button className="btn" onClick={() => setDialog('share')}>Oy iste / paylaş</button>
          {mine ? <Link className="btn alt" to="/garajim">Garajımda yönet</Link> : <button className="btn alt" aria-pressed={Boolean(follow.data)} onClick={toggle}>{follow.data ? 'Takibi bırak' : 'Takip et'}</button>}
          <div className="panel stack small"><h3><Link to={`/garaj/${c.username}`}>{c.display_name || c.username}</Link></h3>{c.verified && <Verified />}<span className="soft">{c.district} / {c.area}</span>
            {c.instagram && <a className="link" href={`https://www.instagram.com/${c.instagram}/`} target="_blank" rel="noopener noreferrer nofollow">Instagram: @{c.instagram}</a>}
            <Link className="link" to={`/garaj/${c.username}`}>Garajı gör</Link></div>
          <button className="link" onClick={() => setDialog('report')}>Bu sergide sorun bildir</button>
        </aside>
      </div>
      {others.length > 0 && <section className="stack others"><h2>Bu garajın diğer sergileri</h2><div className="grid">{others.slice(0, 4).map((o) => <ExhibitCard key={o.id} c={o} />)}</div></section>}
      {zoom !== null && <Zoom photos={photos} start={zoom} name={title(c)} onClose={() => setZoom(null)} />}
      {dialog === 'share' && <Share c={c} photo={photos[0]?.path} onClose={() => setDialog('')} />}
      {dialog === 'report' && <Report id={c.id} onClose={() => setDialog('')} />}
    </div>
  );
}

function Zoom({ photos, start, name, onClose }: { photos: Photo[]; start: number; name: string; onClose: () => void }) {
  const [i, setI] = useState(start);
  const ref = useRef<HTMLDialogElement>(null);
  const move = (d: number) => setI((x) => (x + d + photos.length) % photos.length);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className="zoom" aria-label={`${name}, tam ekran fotoğraf`} onCancel={onClose} onKeyDown={(e) => { if (e.key === 'ArrowRight') move(1); if (e.key === 'ArrowLeft') move(-1); }}>
      <Img path={photos[i].path} alt={`${name}, ${photos[i].angle}`} eager />
      <div className="row between"><button className="btn ghost" onClick={() => move(-1)}>Önceki</button><span>{i + 1}/{photos.length} · {photos[i].angle}</span><button className="btn ghost" onClick={() => move(1)}>Sonraki</button></div>
      <button className="btn ghost close" onClick={onClose}>Kapat</button>
    </dialog>
  );
}

function Share({ c, photo, onClose }: { c: Card; photo?: string; onClose: () => void }) {
  const { toast } = useApp();
  const link = `${location.origin}${location.pathname}#/sergi/${c.id}`;
  const [img, setImg] = useState<{ url: string; file: File } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let url = '';
    if (photo) storyImage(c, photo, `${location.host}${location.pathname}`).then((b) => { url = URL.createObjectURL(b); setImg({ url, file: new File([b], `grid-${c.id}.jpg`, { type: 'image/jpeg' }) }); }, () => setFailed(true));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [c, photo]);
  const canShare = img && navigator.canShare?.({ files: [img.file] });
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast('Bağlantı kopyalandı.'); } catch { toast('Kopyalanamadı. Bağlantıyı elle seçebilirsin.'); } };
  return (
    <Dialog name="Oy iste" onClose={onClose} footer={<div className="stack small">
      <button className="btn" onClick={copy}>Bağlantıyı kopyala</button>
      {img && (canShare ? <button className="btn alt" onClick={() => navigator.share({ files: [img.file], text: `Aracıma oy ver: ${link}` }).catch(() => {})}>Story olarak paylaş</button> : <a className="btn alt" href={img.url} download={`grid-${c.id}.jpg`}>Story görselini indir</a>)}
    </div>}>
      <div className="stack small share">{img ? <img src={img.url} alt="Story görseli önizlemesi" /> : failed ? <p>Story görseli hazırlanamadı, bağlantıyı paylaşabilirsin.</p> : <Loading />}
        <p className="soft sm">İndirme açılmazsa görsele basılı tutup kaydet.</p><input readOnly value={link} aria-label="Sergi bağlantısı" onFocus={(e) => e.target.select()} /></div>
    </Dialog>
  );
}

function Report({ id, onClose }: { id: number; onClose: () => void }) {
  const { toast } = useApp();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    try { await rpc('report_exhibit', { p_id: id, p_reason: reason, p_note: note }); toast('Bildirimin moderatöre ulaştı.'); onClose(); } catch (e) { toast(message(e)); setBusy(false); }
  }
  return (
    <Dialog name="Sorun bildir" onClose={onClose} footer={<button className="btn full-w" disabled={!reason || busy} onClick={send}>Bildir</button>}>
      <fieldset className="stack small"><legend className="soft">Sorun ne?</legend>{REPORT_REASONS.map((r) => <label className="choice" key={r}><input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} />{r}</label>)}</fieldset>
      <label className="field">Not (isteğe bağlı)<textarea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></label>
    </Dialog>
  );
}
