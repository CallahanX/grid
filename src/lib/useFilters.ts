import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { Filters, Sort } from './data.ts';

// Filtreler adreste durur; bağlantı paylaşılınca aynı liste açılır, geri tuşu çalışır.
const KEYS = { type: 'tur', brand: 'marka', series: 'seri', model: 'model', concept: 'konsept', district: 'ilce', area: 'semt' } as const;

export function filterUrl(f: Partial<Filters>): string {
  const p = new URLSearchParams();
  for (const k of Object.keys(KEYS) as (keyof typeof KEYS)[]) if (f[k]) p.set(KEYS[k], f[k]!);
  if (f.tags?.length) p.set('setup', f.tags.join(','));
  if (f.verified) p.set('onayli', '1');
  if (f.q) p.set('q', f.q);
  if (f.sort && f.sort !== 'puan') p.set('sirala', f.sort);
  const s = p.toString();
  return '/sergiler' + (s ? '?' + s : '');
}

export function useFilters(): [Filters, (patch: Partial<Filters>) => void] {
  const { search, pathname } = useLocation();
  const go = useNavigate();
  const f = useMemo<Filters>(() => {
    const p = new URLSearchParams(pathname === '/sergiler' ? search : ''), sort = p.get('sirala') as Sort;
    return {
      ...Object.fromEntries(Object.entries(KEYS).map(([k, v]) => [k, p.get(v) ?? undefined])),
      tags: p.get('setup')?.split(',').filter(Boolean) ?? [], verified: p.get('onayli') === '1', q: p.get('q') ?? '',
      sort: ['oy', 'yeni', 'inceleme'].includes(sort) ? sort : 'puan',
    };
  }, [search, pathname]);
  const set = useCallback((patch: Partial<Filters>) => void go(filterUrl({ ...f, ...patch })), [f, go]);
  return [f, set];
}
