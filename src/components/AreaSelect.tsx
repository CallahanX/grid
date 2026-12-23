import { useState } from 'react';
import { useApp } from '../app.tsx';

export function AreaSelect({ value, onChange }: { value: number | null; onChange: (id: number | null) => void }) {
  const { lookups } = useApp();
  const list = lookups?.locations ?? [];
  const current = list.find((l) => l.id === value);
  const [picked, setPicked] = useState('');
  const district = current?.district ?? picked;
  return (
    <div className="two">
      <label className="field">İlçe<select required value={district} onChange={(e) => { setPicked(e.target.value); onChange(null); }}><option value="" disabled>Seç</option>{[...new Set(list.map((l) => l.district))].map((d) => <option key={d}>{d}</option>)}</select></label>
      <label className="field">Semt<select required disabled={!district} value={value ?? ''} onChange={(e) => onChange(Number(e.target.value))}><option value="" disabled>Seç</option>{list.filter((l) => l.district === district).map((l) => <option key={l.id} value={l.id}>{l.area}</option>)}</select></label>
    </div>
  );
}
