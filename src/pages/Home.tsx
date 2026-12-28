import { useState } from 'react';
import { Link } from 'react-router';
import { useApp, useLoad } from '../app.tsx';
import { Duel } from '../components/Duel.tsx';
import { FilterTree } from '../components/FilterTree.tsx';
import { ExhibitCard, Failed, Loading } from '../components/ui.tsx';
import { listCards } from '../lib/data.ts';
import { at } from '../lib/text.ts';
import { filterUrl, useFilters } from '../lib/useFilters.ts';

export function Home() {
  const [f, set] = useFilters();
  const { lookups } = useApp();
  const [pick, setPick] = useState('');
  // Sekmeler: içinde en çok sergi olan semtler
  const totals = new Map<string, number>();
  for (const x of lookups?.facets ?? []) { const k = `${x.district}|${x.area}`; totals.set(k, (totals.get(k) ?? 0) + x.n); }
  const tabs = [...totals].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k);
  const now = pick || tabs[0] || '';
  const [district, area] = now.split('|');
  const top = useLoad(async () => (now ? (await listCards({ district, area }, 0, 3)).rows : []), [now]);
  const fresh = useLoad(async () => (await listCards({ sort: 'yeni' }, 0, 6)).rows, []);

  return (
    <div className="wrap shell">
      <aside className="side-tree"><FilterTree f={f} set={set} /></aside>
      <div className="stack big">
        <section className="notice"><h2>GRID geliştirme aşamasında</h2><p>Bu site bir girişim fikrinin deneme sürümüdür ve henüz aktif değildir.</p><p>Proje Sahibi: <b>Doğukan Özkan</b></p></section>
        <section className="hero"><h1>Hangisini Grid’e çekersin?</h1><Duel /></section>
        {now && <section className="stack">
          <div className="row between"><h2>{at(area)} öne çıkanlar</h2><Link className="link" to={filterUrl({ district, area })}>Tümünü gör</Link></div>
          {tabs.length > 1 && <div className="segments">{tabs.map((t) => <button key={t} aria-pressed={t === now} onClick={() => setPick(t)}>{t.split('|')[1]}</button>)}</div>}
          <div className="grid">{top.data?.map((c) => <ExhibitCard key={c.id} c={c} />)}</div>
        </section>}
        <section className="stack">
          <div className="row between"><h2>Ankara’da yeni açılanlar</h2><Link className="link" to={filterUrl({ sort: 'yeni' })}>Tümünü gör</Link></div>
          {fresh.error ? <Failed text={fresh.error} retry={fresh.reload} /> : !fresh.data ? <Loading /> : fresh.data.length
            ? <div className="grid">{fresh.data.map((c) => <ExhibitCard key={c.id} c={c} />)}</div>
            : <div className="empty"><h3>Grid’in ilk sırası boş</h3><p>İlk sergiyi sen aç, Ankara sıralaması senin aracınla başlasın.</p><Link className="btn" to="/sergi-ac">Sergi Aç</Link></div>}
        </section>
      </div>
    </div>
  );
}
