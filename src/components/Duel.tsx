import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useApp } from '../app.tsx';
import { nextDuel } from '../lib/data.ts';
import { addPending, GUEST_LIMIT, pendingVotes } from '../lib/guestVotes.ts';
import { message, rpc } from '../lib/supabase.ts';
import { pairKey } from '../lib/text.ts';
import { title, type Duel as DuelT } from '../lib/types.ts';
import { Failed, Img, Loading } from './ui.tsx';

type Result = { winner: number; percent: [number, number]; total: number; delta?: number };
const seen: string[] = []; // bu ziyarette gösterilen eşleşmeler

export function Duel({ onVote }: { onVote?: () => void }) {
  const { ready, session, toast } = useApp();
  const go = useNavigate();
  const [duel, setDuel] = useState<DuelT | null | undefined>(undefined);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const uid = session?.user.id;

  const next = useCallback(async () => {
    setResult(null); setError(''); setDuel(undefined);
    try {
      const d = await nextDuel([...seen, ...pendingVotes().map((v) => pairKey(v.winner, v.loser))]);
      if (d) seen.push(pairKey(d.a.id, d.b.id));
      setDuel(d);
    } catch (e) { setError(message(e)); }
  }, []);
  useEffect(() => { if (ready) void next(); }, [ready, uid, next]);

  async function vote(winner: number) {
    if (!duel || result || busy.current) return;
    const { a, b } = duel, loser = winner === a.id ? b.id : a.id, first = winner === a.id;
    busy.current = true;
    try {
      if (uid) {
        const r = await rpc<{ percent: number; total: number; delta: number }>('cast_vote', { p_winner: winner, p_loser: loser });
        setResult({ winner, percent: first ? [r.percent, 100 - r.percent] : [100 - r.percent, r.percent], total: r.total, delta: r.delta });
      } else if (pendingVotes().length >= GUEST_LIMIT) {
        toast(`${GUEST_LIMIT} oyun hazır. Sayılması için giriş yap.`); go('/giris?don=/kafa-kafaya'); return;
      } else {
        const [s] = await rpc<{ a_votes: number; b_votes: number }[]>('duel_share', { p_a: a.id, p_b: b.id });
        addPending({ winner, loser });
        const av = (s?.a_votes ?? 0) + (first ? 1 : 0), bv = (s?.b_votes ?? 0) + (first ? 0 : 1), p = Math.round((100 * av) / (av + bv));
        setResult({ winner, percent: [p, 100 - p], total: av + bv });
      }
      onVote?.();
    } catch (e) { toast(message(e)); void next(); } finally { busy.current = false; }
  }

  if (error) return <Failed text={error} retry={next} />;
  if (duel === undefined) return <div className="duel-wait"><Loading /></div>;
  if (duel === null) return (
    <div className="stack duel-end"><p>{uid ? 'Şimdilik bütün eşleşmelere oy verdin. Yeni sergiler geldikçe yeni düellolar açılır.' : 'Düello için yayında en az iki sergi gerekiyor. İlk araçlardan biri seninki olsun.'}</p><Link className="btn" to="/sergi-ac">Sergi Aç</Link></div>
  );
  const pair = [duel.a, duel.b];
  return (
    <>
      <span className="chip">Eşleşme: {duel.pool}</span>
      <div className="duel" key={pairKey(duel.a.id, duel.b.id)}>
        {pair.map((c, i) => (
          <button key={c.id} className={result?.winner === c.id ? 'side won' : 'side'} aria-disabled={Boolean(result)} onClick={() => vote(c.id)}>
            <span className="frame"><Img path={c.cover} alt="" eager />{result && <span className="percent"><i style={{ width: `${result.percent[i]}%` }} />%{result.percent[i]}</span>}</span>
            <span className="text"><b>{title(c)}</b><span className="soft sm">{c.district} / {c.area}</span>
              {result?.delta !== undefined && <span className="sm">Puan {c.rating + (result.winner === c.id ? result.delta : -result.delta)} ({result.winner === c.id ? '+' : '−'}{result.delta})</span>}</span>
          </button>
        ))}
        <span className="vs" aria-hidden="true">VS</span>
      </div>
      <div className="row between duel-foot" aria-live="polite">
        {result
          ? <><button className="btn grow" onClick={next}>Sonraki eşleşme</button><span className="sm">{result.total} oy</span><Link className="link" to={`/sergi/${result.winner}`}>Sergiyi incele</Link></>
          : <><span>Beğendiğine dokun.</span><button className="btn ghost" onClick={next}>Pas geç</button></>}
      </div>
    </>
  );
}
