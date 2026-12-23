import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { photoUrl } from '../lib/supabase.ts';
import { badge } from '../lib/text.ts';
import { title, type Card } from '../lib/types.ts';

export const Loading = () => <div className="loading" role="status"><span>Yükleniyor</span></div>;
export const Failed = ({ text, retry }: { text: string; retry?: () => void }) => (
  <div className="empty"><p>{text}</p>{retry && <button className="btn alt" onClick={retry}>Yeniden dene</button>}</div>
);
export const Verified = () => (
  <span className="verified"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="currentColor" /><path d="M4.500 8.200l2.300 2.300 4.700-4.900" fill="none" stroke="#fff" strokeWidth="1.800" /></svg>Onaylı Garaj</span>
);
export const Logo = () => <svg viewBox="0 0 26 26" aria-hidden="true"><path d="M2 24V4H16V24M12 24V13H24V24" fill="none" stroke="currentColor" strokeWidth="4" /></svg>;
export const Img = ({ path, alt, eager }: { path: string | null; alt: string; eager?: boolean }) =>
  path ? <img src={photoUrl(path)} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" /> : <span className="noimg" />;

export function ExhibitCard({ c }: { c: Card }) {
  return (
    <Link className="card" to={`/sergi/${c.id}`}>
      <div className="frame"><Img path={c.cover} alt={title(c)} /><span className="rank">{badge(c)}</span></div>
      <div className="body">
        <div><h3>{title(c)}</h3>{c.nickname && <span className="soft sm">“{c.nickname}”</span>}</div>
        <span className="soft sm">{c.district} / {c.area}</span>
        <div className="row tight"><span className="chip">{c.concept}</span>{c.verified && <Verified />}</div>
        {c.tags.length > 0 && <span className="sm">{c.tags.slice(0, 3).join(' • ')}</span>}
        <div className="score"><b>{c.rating}</b><span className="soft sm">{c.vote_count} oy</span></div>
      </div>
    </Link>
  );
}
export function ExhibitRow({ c, place }: { c: Card; place?: number }) {
  return (
    <Link to={`/sergi/${c.id}`}>
      <div className="frame"><Img path={c.cover} alt="" /></div>
      <div><h3>{place && `P${place} · `}{title(c)}</h3><span className="soft sm">{c.district} / {c.area} · {c.concept}</span></div>
      <div className="right"><b>{c.rating}</b><br /><span className="soft sm">{c.vote_count} oy</span></div>
    </Link>
  );
}

export function Dialog({ name, onClose, children, footer }: { name: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} aria-label={name} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="sheet">
        <header className="row between"><h2>{name}</h2><button className="link" onClick={onClose}>Kapat</button></header>
        <section>{children}</section>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  );
}

export function NeedLogin({ why }: { why: string }) {
  const { pathname } = useLocation();
  return <div className="wrap narrow stack"><h1>Önce giriş yap</h1><p>{why}</p><Link className="btn" to={`/giris?don=${encodeURIComponent(pathname)}`}>Giriş yap</Link></div>;
}
