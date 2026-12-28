import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, useNavigate, useSearchParams } from 'react-router';
import { useApp } from '../app.tsx';
import { Logo } from './ui.tsx';

const NAV = [
  ['/', 'Vitrin', 'M3 10l9-7 9 7v11h-6v-7H9v7H3z'],
  ['/sergiler', 'Sergiler', 'M3 5h18M3 12h18M3 19h18'],
  ['/kafa-kafaya', 'Kafa Kafaya', 'M9 4H3v16h6M15 4h6v16h-6M12 2v20'],
  ['/siralama', 'Sıralama', 'M4 21V11h5v10M9 21V4h6v17M15 21v-7h5v7'],
  ['/garajim', 'Garajım', 'M3 21V9l9-6 9 6v12M7 21v-8h10v8M7 17h10'],
] as const;

export function Layout({ children }: { children: ReactNode }) {
  const { unread, moderator, session } = useApp();
  const [params] = useSearchParams();
  const [q, setQ] = useState('');
  const go = useNavigate();
  const urlQ = params.get('q') ?? '';
  useEffect(() => setQ(urlQ), [urlQ]);
  // Google girişi ana sayfaya döner; kullanıcı kaldığı sayfaya götürülür.
  useEffect(() => {
    if (!session) return;
    try { const back = sessionStorage.getItem('grid-don'); sessionStorage.removeItem('grid-don'); if (back) go(back, { replace: true }); } catch { /* yok */ }
  }, [session, go]);
  const search = (e: FormEvent) => { e.preventDefault(); go(q.trim() ? `/sergiler?q=${encodeURIComponent(q.trim())}` : '/sergiler'); (document.activeElement as HTMLElement)?.blur(); };
  const dot = (to: string) => to === '/garajim' && unread > 0 && <span className="dot" aria-label={`${unread} yeni bildirim`}>{unread}</span>;
  return (
    <>
      <a className="skip" href="#icerik" onClick={(e) => { e.preventDefault(); document.getElementById('icerik')!.focus(); }}>İçeriğe geç</a>
      <header className="top"><p className="stage"><b>Geliştirme aşamasında, aktif değil</b> <span>Proje Sahibi: Doğukan Özkan</span></p><div className="wrap">
        <Link className="logo" to="/" aria-label="GRID ana sayfa"><Logo />GRID</Link>
        <form role="search" onSubmit={search}><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Marka, model, semt veya garaj ara" aria-label="Ara" enterKeyHint="search" /></form>
        <nav aria-label="Ana menü">{NAV.slice(1).map(([to, t]) => <NavLink key={to} to={to}>{t}{dot(to)}</NavLink>)}</nav>
        <Link className="btn" to="/sergi-ac">Sergi Aç</Link>
      </div></header>
      <main id="icerik" tabIndex={-1}>{children}</main>
      <footer className="foot"><div className="wrap">
        <b>GRID · Aracını Grid’e çek.</b>
        <p>GRID, geliştirme aşamasında olan bir girişim fikridir. Henüz aktif bir hizmet değildir; gördüklerin deneme sürümüdür.</p>
        <p>Proje Sahibi: <b>Doğukan Özkan</b></p>
        <nav className="row" aria-label="Alt bağlantılar"><Link to="/kurallar">Kurallar</Link><Link to="/gizlilik">Gizlilik ve KVKK</Link><Link to="/kosullar">Kullanım koşulları</Link>{moderator && <Link to="/yonetim">Moderatör paneli</Link>}</nav>
      </div></footer>
      <nav className="tabs" aria-label="Alt menü">{NAV.map(([to, t, d]) => (
        <NavLink key={to} to={to} end={to === '/'}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={d} /></svg><span>{t}</span>{dot(to)}</NavLink>
      ))}</nav>
    </>
  );
}
