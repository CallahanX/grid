import { useMemo } from 'react';
import { useApp } from '../app.tsx';
import type { Filters } from '../lib/data.ts';
import { CONCEPTS, TAGS, type Facet } from '../lib/types.ts';

type Props = { f: Filters; set: (patch: Partial<Filters>) => void };
const VEHICLE = ['type', 'brand', 'series', 'model'] as const;
const uniq = <T,>(x: T[]) => [...new Set(x)];

/** Sahibinden düzeni: seçtikçe daralan ağaç. Üst düzeyler tıklanınca geri açılır. */
export function FilterTree({ f, set }: Props) {
  const { lookups } = useApp();
  const l = lookups;
  // Metin, etiket ve rozet filtreleri sayılara yansımaz; yanlış sayı göstermektense gizlenir.
  const showCounts = !f.q && !f.verified && !f.tags.length;
  const count = useMemo(() => (patch: Partial<Filters>) => {
    const w = { ...f, ...patch };
    return (l?.facets ?? []).filter((x) => (['type', 'brand', 'series', 'model', 'concept', 'district', 'area'] as const).every((k) => !w[k] || x[k as keyof Facet] === w[k])).reduce((t, x) => t + x.n, 0);
  }, [l, f]);
  if (!l) return null;

  const item = (label: string, patch: Partial<Filters>, depth = 0, on = false, counted = patch) => (
    <button key={label + depth} className={on ? 'node on' : 'node'} aria-pressed={on} style={{ paddingLeft: 6 + depth * 14 }} onClick={() => set(patch)}>{label}{showCounts && <span>{count(counted)}</span>}</button>
  );
  const vehicle = (level: number) => Object.fromEntries(VEHICLE.map((k, i) => [k, i < level ? f[k] : undefined]));
  const depth = VEHICLE.findIndex((k) => !f[k]);
  const open = depth < 0 ? 3 : depth; // seçilecek düzey
  const options = uniq(l.catalog.filter((c) => VEHICLE.slice(0, open).every((k) => c[k] === f[k])).map((c) => c[VEHICLE[open]]));
  const places = l.locations;

  return (
    <div className="tree">
      <h3>Araç</h3>
      {open > 0 && item('‹ Tüm araçlar', vehicle(0))}
      {VEHICLE.slice(0, open).map((k, i) => item(f[k]!, { ...vehicle(i), [k]: f[k] }, i, i === open - 1 && depth >= 0))}
      {options.map((o) => item(o, { ...vehicle(open), [VEHICLE[open]]: o }, open, f[VEHICLE[open]] === o))}
      <h3>Konsept</h3>
      {CONCEPTS.map((c) => item(c, { concept: f.concept === c ? undefined : c }, 0, f.concept === c, { concept: c }))}
      <h3>Ankara</h3>
      {f.district ? <>
        {item('‹ Tüm Ankara', { district: undefined, area: undefined })}
        {item(f.district, { area: undefined }, 0, !f.area)}
        {places.filter((p) => p.district === f.district).map((p) => item(p.area, { area: p.area }, 1, f.area === p.area))}
      </> : uniq(places.map((p) => p.district)).map((d) => item(d, { district: d, area: undefined }))}
      <h3>Setup</h3>
      <label><input type="checkbox" checked={f.verified} onChange={(e) => set({ verified: e.target.checked })} />Yalnızca Onaylı Garaj</label>
      {TAGS.map((t) => <label key={t}><input type="checkbox" checked={f.tags.includes(t)} onChange={(e) => set({ tags: e.target.checked ? [...f.tags, t] : f.tags.filter((x) => x !== t) })} />{t}</label>)}
    </div>
  );
}
