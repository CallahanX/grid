import { Link, useSearchParams } from 'react-router';
import { useApp, useLoad } from '../app.tsx';
import { ExhibitRow, Failed, Img, Loading } from '../components/ui.tsx';
import { listCards, type Filters } from '../lib/data.ts';
import { CONCEPTS, RANK_MIN, title } from '../lib/types.ts';

const TABS = [['genel', 'Ankara genel'], ['bolge', 'Bölge'], ['konsept', 'Konsept'], ['model', 'Marka / model']] as const;

export function Rankings() {
  const [p, setP] = useSearchParams();
  const { lookups } = useApp();
  const tab = TABS.find(([k]) => k === p.get('tablo'))?.[0] ?? 'genel';
  const facets = lookups?.facets ?? [];
  const areas = lookups?.locations ?? [];
  const cars = [...new Set(facets.filter((x) => x.brand !== 'Diğer').flatMap((x) => [x.brand, `${x.brand}|${x.series}`, `${x.brand}|${x.series}|${x.model}`]))].sort((a, b) => a.localeCompare(b, 'tr'));
  const pick = p.get('sec') ?? (tab === 'bolge' ? 'Yenimahalle' : tab === 'konsept' ? 'Alman' : tab === 'model' ? cars[0] ?? '' : '');
  const [x, y, z] = pick.split('|');
  const f: Partial<Filters> = tab === 'bolge' ? { district: x, area: y } : tab === 'konsept' ? { concept: pick } : tab === 'model' && pick ? { brand: x, series: y, model: z } : {};
  const key = tab + pick;
  const list = useLoad(async () => ({ key, ...(await listCards(f, 0, 50)) }), [key]);
  const rows = list.data?.key === key ? list.data.rows : null;
  const name = tab === 'genel' ? 'Ankara genel' : pick.split('|').at(-1);
  const choose = (sec: string) => setP({ tablo: tab, sec });

  return (
    <div className="wrap mid stack">
      <h1>Grid sıralaması</h1>
      <div className="segments">{TABS.map(([k, t]) => <button key={k} aria-pressed={tab === k} onClick={() => setP(k === 'genel' ? {} : { tablo: k })}>{t}</button>)}</div>
      {tab === 'bolge' && <select value={pick} onChange={(e) => choose(e.target.value)} aria-label="Bölge seç">{[...new Set(areas.map((a) => a.district))].map((d) => <optgroup key={d} label={d}><option value={d}>{d} (tüm ilçe)</option>{areas.filter((a) => a.district === d).map((a) => <option key={a.id} value={`${d}|${a.area}`}>{a.area}</option>)}</optgroup>)}</select>}
      {tab === 'konsept' && <select value={pick} onChange={(e) => choose(e.target.value)} aria-label="Konsept seç">{CONCEPTS.map((c) => <option key={c}>{c}</option>)}</select>}
      {tab === 'model' && cars.length > 0 && <select value={pick} onChange={(e) => choose(e.target.value)} aria-label="Marka veya model seç">{cars.map((c) => <option key={c} value={c}>{c.split('|').join(' › ')}</option>)}</select>}
      {list.error ? <Failed text={list.error} retry={list.reload} /> : !rows ? <Loading /> : rows.length < RANK_MIN ? <>
        <div className="empty"><h2>{name}: {rows.length}/{RANK_MIN} sergi</h2><p>Bu sıralama {RANK_MIN} sergi olunca açılır.</p><Link className="btn" to="/sergi-ac">Sergi Aç</Link></div>
        {rows.length > 0 && <div className="list">{rows.map((c) => <ExhibitRow key={c.id} c={c} />)}</div>}
      </> : <>
        <div className="podium">{rows.slice(0, 3).map((c, i) => <Link key={c.id} to={`/sergi/${c.id}`}><strong>P{i + 1}</strong><div className="frame"><Img path={c.cover} alt="" eager /></div><p><b>{title(c)}</b>{c.rating} puan</p></Link>)}</div>
        {rows.length > 3 && <div className="list">{rows.slice(3).map((c, i) => <ExhibitRow key={c.id} c={c} place={i + 4} />)}</div>}
      </>}
    </div>
  );
}
