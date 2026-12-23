import { useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { useApp } from '../app.tsx';
import { pendingVotes } from '../lib/guestVotes.ts';
import { db, message } from '../lib/supabase.ts';
import { isInApp } from '../lib/text.ts';

export default function Login() {
  const { session, ready, toast } = useApp();
  const [p] = useSearchParams();
  const wanted = p.get('don') ?? '/garajim', back = /^\/(?!\/)/.test(wanted) ? wanted : '/garajim';
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  if (ready && session) return <Navigate to={back} replace />;
  const waiting = pendingVotes().length;
  const google = import.meta.env.VITE_GOOGLE_LOGIN === '1' && !isInApp();

  async function send(e?: FormEvent) {
    e?.preventDefault(); setBusy(true);
    const { error } = await db.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) toast(message(error)); else { setSent(true); setCode(''); }
  }
  async function verify(e: FormEvent) {
    e.preventDefault(); setBusy(true);
    const { error } = await db.auth.verifyOtp({ email: email.trim(), token: code, type: 'email' });
    setBusy(false);
    if (error) { toast(message(error)); setCode(''); }
  }
  return (
    <div className="wrap tiny stack">
      <h1>{waiting ? 'Oyların sayılsın' : 'GRID’e gir'}</h1>
      <p>{sent ? <>Kodu <b>{email}</b> adresine gönderdik. Gelmediyse spam klasörüne bak.</> : 'E-postana 6 haneli kod göndeririz. Şifre yok, bu sayfadan ayrılman gerekmez.'}</p>
      {sent ? <form className="stack" onSubmit={verify}>
        <label className="field">6 haneli kod<input className="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></label>
        <button className="btn" disabled={busy || code.length !== 6}>Giriş yap</button>
        <div className="row between"><button type="button" className="link" onClick={() => setSent(false)}>E-postayı değiştir</button><button type="button" className="link" disabled={busy} onClick={() => send()}>Yeniden gönder</button></div>
      </form> : <form className="stack" onSubmit={send}>
        <label className="field">E-posta<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ornek@eposta.com" /></label>
        <button className="btn" disabled={busy}>Kod gönder</button>
        {google && <button type="button" className="btn alt" onClick={() => { try { sessionStorage.setItem('grid-don', back); } catch { /* yok */ } void db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } }); }}>Google ile devam et</button>}
      </form>}
      <p className="soft sm">Devam ederek <Link to="/kosullar">Kullanım Koşulları</Link>’nı kabul eder, <Link to="/gizlilik">KVKK Aydınlatma Metni</Link>’ni okuduğunu belirtirsin.</p>
    </div>
  );
}
