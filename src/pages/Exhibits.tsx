import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useLoad } from '../app.tsx';
import { FilterTree } from '../components/FilterTree.tsx';
import { Dialog, ExhibitCard, ExhibitRow, Failed, Loading } from '../components/ui.tsx';
import { listCards, PAGE, SORTS, type Filters, type Sort } from '../lib/data.ts';
import { filterUrl, useFilters } from '../lib/useFilters.ts';
import { RANK_MIN } from '../lib/types.ts';

const savedView = () => { try { return localStorage.getItem('grid-gorunum') === 'liste' ? 'liste' : 'vitrin'; } catch { return 'vitrin'; } };

export function Exhibits() {
  const [f, set] = useFilters();
  const key = filterUrl(f);
  const [view, setView] = useState<string>(savedView);
  const [open, setOpen] = useState(false);
  const [pages, setPages] = useState(1);
  useEffect(() => setPages(1), [key]);
  const list = useLoad(async () => ({ key, ...(await listCards(f, 0, pages * PAGE)) }), [key, pages]);
  const near: Partial<Filters> = f.area ? { district: f.district } : f.district ? { concept: f.concept } : f.concept ? { concept: f.concept } : {};
  const nearby = useLoad(async () => (list.data?.count === 0 ? (await listCards(near, 0, 3)).rows : []), [list.data]);
  const show = (v: string) => { setView(v); try { localStorage.setItem('grid-gorunum', v); } catch { /* saklanamadı */ } };
  const n = [f.type, f.concept, f.district, f.verified].filter(Boolean).length + f.tags.length;
  const none = { type: undefined, brand: undefined, series: undefined, model: undefined, concept: undefined, district: undefined, area: undefined, tags: [], verified: false, q: '' };

  const crumbs: [string, Partial<Filters>][] = [];
  if (f.district) crumbs.push(['Ankara', { ...none, sort: f.sort }], [f.district, { ...none, district: f.district }]);
  if (f.area) crumbs.push([f.area, { ...none, district: f.district, area: f.area }]);
  const place = { district: f.district, area: f.area };
  if (f.concept) crumbs.push([f.concept, { ...none, ...place, concept: f.concept }]);
  (['type', 'brand', 'series', 'model'] as const).forEach((k, i, a) => { if (f[k]) crumbs.push([f[k]!, { ...none, ...place, concept: f.concept, ...Object.fromEntries(a.slice(0, i + 1).map((x) => [x, f[x]])) }]); });
  const heading = f.model ?? f.series ?? f.brand ?? f.type ?? f.concept ?? f.area ?? f.district ?? 'Tüm sergiler';
  const rows = list.data?.key === key || pages > 1 ? list.data?.rows : undefined;

  return (
    <div className="wrap shell">
      <aside className="side-tree"><FilterTree f={f} set={set} /></aside>
      <div className="stack">
        <div>
          <nav className="crumbs" aria-label="Gezinme yolu"><Link to="/">GRID</Link> › <Link to="/sergiler">Sergiler</Link>{crumbs.map(([t, p]) => <Fragment key={t}> › <Link to={filterUrl(p)}>{t}</Link></Fragment>)}</nav>
          <h1>{heading}</h1>
          <span className="soft" aria-live="polite">{list.data ? `${list.data.count} sergi` : ' '}{f.q && ` · “${f.q}” araması`}</span>
        </div>
        <div className="row toolbar">
          <button className="btn alt only-small" onClick={() => setOpen(true)}>Filtrele{n > 0 && ` (${n})`}</button>
          <select value={f.sort} onChange={(e) => set({ sort: e.target.value as Sort })} aria-label="Sırala">{Object.entries(SORTS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select>
          <div className="segments"><button aria-pressed={view === 'vitrin'} onClick={() => show('vitrin')}>Vitrin</button><button aria-pressed={view === 'liste'} onClick={() => show('liste')}>Liste</button></div>
        </div>
        {list.error ? <Failed text={list.error} retry={list.reload} /> : !rows ? <Loading /> : rows.length ? <>
          {view === 'vitrin' ? <div className="grid">{rows.map((c) => <ExhibitCard key={c.id} c={c} />)}</div> : <div className="list">{rows.map((c) => <ExhibitRow key={c.id} c={c} />)}</div>}
          {rows.length < (list.data?.count ?? 0) && <button className="btn alt" onClick={() => setPages(pages + 1)}>Daha fazla göster</button>}
        </> : <>
          <div className="empty"><h2>Burada henüz sergi yok</h2><p>{f.q ? 'Yazımı kontrol et ya da daha kısa bir arama dene.' : `İlk sergiyi sen aç. Bölge ve model sıralamaları ${RANK_MIN} sergide başlar.`}</p><div className="row"><Link className="btn" to="/sergi-ac">Sergi Aç</Link><Link className="link" to="/sergiler">Filtreleri temizle</Link></div></div>
          {nearby.data && nearby.data.length > 0 && <><h2>Bunlara da bak</h2><div className="grid">{nearby.data.map((c) => <ExhibitCard key={c.id} c={c} />)}</div></>}
        </>}
      </div>
      {open && <Dialog name="Filtrele" onClose={() => setOpen(false)} footer={<div className="row"><Link className="link" to="/sergiler">Temizle</Link><button className="btn grow" onClick={() => setOpen(false)}>{list.data?.count ?? 0} sergiyi göster</button></div>}><FilterTree f={f} set={set} /></Dialog>}
    </div>
  );
}
