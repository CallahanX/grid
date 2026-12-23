import { Link, useParams } from 'react-router';
import { useLoad } from '../app.tsx';
import { ExhibitCard, Failed, Loading, Verified } from '../components/ui.tsx';
import { cardsOf } from '../lib/data.ts';
import { db } from '../lib/supabase.ts';

export default function PublicGarage() {
  const name = useParams().username ?? '';
  const g = useLoad(async () => {
    const { data, error } = await db.from('profiles').select('username, display_name, instagram, verified, locations(district, area)').eq('username', name).maybeSingle();
    if (error) throw error;
    return { p: data as unknown as { username: string; display_name: string; instagram: string | null; verified: boolean; locations: { district: string; area: string } | null } | null, cards: data ? await cardsOf(name) : [] };
  }, [name]);
  if (g.error) return <div className="wrap"><Failed text={g.error} retry={g.reload} /></div>;
  if (!g.data) return <Loading />;
  const { p, cards } = g.data;
  if (!p) return <div className="wrap narrow stack"><h1>Böyle bir garaj yok</h1><Link className="link" to="/sergiler">Sergilere dön</Link></div>;
  return (
    <div className="wrap page stack">
      <div className="stack small"><h1>{p.display_name || p.username}</h1><div className="row"><span className="soft">@{p.username}</span>{p.verified && <Verified />}{p.locations && <span className="soft">{p.locations.district} / {p.locations.area}</span>}</div>
        {p.instagram && <a className="link" href={`https://www.instagram.com/${p.instagram}/`} target="_blank" rel="noopener noreferrer nofollow">Instagram: @{p.instagram}</a>}</div>
      {cards.length ? <div className="grid">{cards.map((c) => <ExhibitCard key={c.id} c={c} />)}</div> : <div className="empty"><p>Bu garajda yayında sergi yok.</p></div>}
    </div>
  );
}
