import { useState } from 'react';
import { useApp } from '../app.tsx';
import { Duel } from '../components/Duel.tsx';
import { GUEST_LIMIT, pendingVotes } from '../lib/guestVotes.ts';

export function DuelPage() {
  const { session, ready } = useApp();
  const [votes, setVotes] = useState(0);
  return (
    <div className="wrap duel-page"><section className="hero full">
      <h1>Kafa Kafaya</h1>
      <p className="lead">{!ready ? ' ' : session ? (votes ? `Bu turda ${votes} oy kullandın.` : 'Hangisi daha iyi? Seçimin puanı anında değiştirir.') : `Oyların cihazında bekler, giriş yapınca sayılır (${pendingVotes().length}/${GUEST_LIMIT}).`}</p>
      <Duel onVote={() => setVotes((v) => v + 1)} />
    </section></div>
  );
}
