import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useApp, useLoad } from '../app.tsx';
import { AreaSelect } from '../components/AreaSelect.tsx';
import { PlateEditor } from '../components/PlateEditor.tsx';
import { Failed, Loading, NeedLogin } from '../components/ui.tsx';
import { exhibits, removeFiles } from '../lib/data.ts';
import { finish, open, type Mask } from '../lib/photo.ts';
import { db, message, photoUrl, rpc } from '../lib/supabase.ts';
import { ANGLES, CONCEPTS, FUELS, SETUP_GROUPS, TAGS, title, type Exhibit, type Setup } from '../lib/types.ts';

type Form = { type: string; brand: string; series: string; catalog_id: number | null; custom_model: string; concept: string; year: string; engine: string; fuel: string; color: string; location_id: number | null; tags: string[]; setup: Setup; nickname: string; story: string };
type Shot = { key: string; angle: string; preview: string; blob?: Blob; masks: Mask[]; noPlate: boolean; saved?: { path: string; thumb: string } };

const EMPTY: Form = { type: 'Otomobil', brand: '', series: '', catalog_id: null, custom_model: '', concept: '', year: '', engine: '', fuel: 'Benzin', color: '', location_id: null, tags: [], setup: {}, nickname: '', story: '' };
const STEPS = ['Aracın', 'Bölgen', 'Setup ve hikaye', 'Fotoğraflar', 'Plakanı gizle', 'Kontrol et ve gönder'];
const DRAFT = 'grid-sergi-taslagi';
const loadDraft = (): Form => { try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(DRAFT) ?? '{}') }; } catch { return EMPTY; } };
const uniq = (x: string[]) => [...new Set(x)];

export default function Submit() {
  const { ready, session, lookups, lookupError, reloadLookups } = useApp();
  const id = useParams().id;
  const uid = session?.user.id;
  const old = useLoad(async () => (id && uid ? (await exhibits({ id: Number(id), owner: uid }))[0] ?? null : null), [id, uid]);
  if (!ready) return <Loading />;
  if (!uid) return <NeedLogin why="Sergini daha sonra düzenleyebilmen ve onay haberini alabilmen için hesabın olmalı." />;
  if (lookupError && !lookups) return <div className="wrap"><Failed text={lookupError} retry={reloadLookups} /></div>;
  if (!lookups || (id && !old.data && !old.error)) return <Loading />;
  if (old.error || (id && (!old.data || old.data.status === 'hidden'))) return <div className="wrap"><Failed text="Bu sergi düzenlenemiyor." /></div>;
  return <Wizard uid={uid} old={old.data ?? undefined} />;
}

function Wizard({ uid, old }: { uid: string; old?: Exhibit }) {
  const { lookups, profile, toast } = useApp();
  const go = useNavigate();
  const { catalog, locations } = lookups!;
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>(() => old
    ? { type: old.catalog.type, brand: old.catalog.brand, series: old.catalog.series, catalog_id: old.catalog_id, custom_model: old.custom_model ?? '', concept: old.concept, year: String(old.year), engine: old.engine, fuel: old.fuel, color: old.color, location_id: old.location_id, tags: old.tags, setup: old.setup, nickname: old.nickname, story: old.story }
    : loadDraft());
  const [shots, setShots] = useState<Shot[]>(() => old?.exhibit_photos.map((p) => ({ key: p.path, angle: p.angle, preview: photoUrl(p.thumb), masks: [], noPlate: true, saved: { path: p.path, thumb: p.thumb } })) ?? []);
  const [declared, setDeclared] = useState(false);
  const [busy, setBusy] = useState('');
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const put = (x: Partial<Form>) => setF((v) => ({ ...v, ...x }));
  useEffect(() => { if (!old) try { localStorage.setItem(DRAFT, JSON.stringify(f)); } catch { /* saklanamadı */ } }, [f, old]);
  useEffect(() => { if (!old && !f.location_id && profile?.location_id) put({ location_id: profile.location_id }); }, [profile, old]); // eslint-disable-line react-hooks/exhaustive-deps

  const other = f.brand === 'Diğer';
  const ofType = useMemo(() => catalog.filter((c) => c.type === f.type), [catalog, f.type]);
  const ofBrand = ofType.filter((c) => c.brand === f.brand);
  const fresh = shots.filter((s) => s.blob);
  const row = catalog.find((c) => c.id === f.catalog_id);
  const area = locations.find((l) => l.id === f.location_id);

  function problem(): string {
    if (step === 0) {
      if (!f.catalog_id) return 'Marka, seri ve modeli seç.';
      if (other && f.custom_model.trim().length < 2) return 'Aracının marka ve modelini yaz.';
      if (!f.concept) return 'Konsept seç.';
      const y = Number(f.year);
      if (!Number.isInteger(y) || y < 1900 || y > new Date().getFullYear() + 1) return 'Yılı dört haneli yaz.';
      if (!f.engine.trim()) return 'Motor ya da paketi yaz.';
      if (f.color.trim().length < 2) return 'Rengi yaz.';
    }
    if (step === 1 && !f.location_id) return 'İlçe ve semtini seç.';
    if (step === 3 && (shots.length < 3 || shots.length > 5)) return '3 ile 5 arasında fotoğraf ekle.';
    if (step === 4) {
      const i = shots.findIndex((s) => s.blob && !s.masks.length && !s.noPlate);
      if (i >= 0) return `${i + 1}. fotoğrafta plakayı kapat ya da plaka görünmediğini işaretle.`;
      if (!declared) return 'Devam etmek için beyanı onayla.';
    }
    return '';
  }
  const next = () => {
    const p = problem();
    if (p) return toast(p);
    if (step === 5) return void send();
    setStep(step + 1); scrollTo(0, 0);
  };

  async function add(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])]; e.target.value = '';
    const room = 5 - shots.length;
    if (files.length > room) toast(`En fazla 5 fotoğraf eklenir${room ? `, ilk ${room} tanesi alındı` : ''}.`);
    setBusy('Fotoğraflar hazırlanıyor');
    for (const file of files.slice(0, room)) try {
      const blob = await open(file), preview = URL.createObjectURL(blob);
      previews.current.push(preview);
      setShots((s) => [...s, { key: crypto.randomUUID(), angle: ANGLES[Math.min(s.length, 5)], preview, blob, masks: [], noPlate: false }]);
    } catch (x) { toast((x as Error).message); }
    setBusy('');
  }
  const patch = (key: string, x: Partial<Shot>) => setShots((s) => s.map((v) => (v.key === key ? { ...v, ...x } : v)));
  const move = (i: number, to: number) => setShots((s) => { const c = [...s]; c.splice(to, 0, ...c.splice(i, 1)); return c; });

  async function send() {
    const uploaded: string[] = [];
    try {
      const photos = [];
      for (const [i, s] of shots.entries()) {
        if (s.saved) { photos.push({ ...s.saved, angle: s.angle }); continue; }
        setBusy(`Fotoğraf yükleniyor (${i + 1}/${shots.length})`);
        const { full, thumb } = await finish(s.blob!, s.masks), base = `${uid}/${crypto.randomUUID()}`;
        const files = [[`${base}.jpg`, full], [`${base}-k.jpg`, thumb]] as const;
        for (const [path, body] of files) {
          const { error } = await db.storage.from('photos').upload(path, body, { contentType: 'image/jpeg', cacheControl: '31536000' });
          if (error) throw error;
          uploaded.push(path);
        }
        photos.push({ path: files[0][0], thumb: files[1][0], angle: s.angle });
      }
      setBusy('Gönderiliyor');
      const setup = Object.fromEntries(SETUP_GROUPS.map((g) => [g, (f.setup[g] ?? []).map((x) => x.trim()).filter(Boolean)]).filter(([, l]) => l!.length));
      await rpc('submit_exhibit', { p_id: old?.id ?? null, p_photos: photos, p: { catalog_id: f.catalog_id, custom_model: other ? f.custom_model : null, concept: f.concept, location_id: f.location_id, year: Number(f.year), engine: f.engine, fuel: f.fuel, color: f.color, nickname: f.nickname, story: f.story, tags: f.tags, setup, declared } });
      const kept = new Set(shots.map((s) => s.saved?.path));
      if (old) await removeFiles(old.exhibit_photos.filter((p) => !kept.has(p.path)).flatMap((p) => [p.path, p.thumb]));
      try { localStorage.removeItem(DRAFT); } catch { /* yok */ }
      toast('Sergin onaya gönderildi.'); go('/garajim');
    } catch (e) { await removeFiles(uploaded).catch(() => {}); toast(message(e)); setBusy(''); }
  }

  return (
    <div className="wrap narrow stack wizard">
      <span className="soft">Adım {step + 1} / {STEPS.length}</span>
      <div className="steps" aria-hidden="true">{STEPS.map((s, i) => <i key={s} className={i <= step ? 'on' : ''} />)}</div>
      <h1>{STEPS[step]}</h1>
      {old?.status === 'approved' && step === 0 && <p className="panel">Değişiklik yapınca sergi yeniden onaya düşer ve onaylanana kadar vitrinde görünmez. Puanın korunur.</p>}

      {step === 0 && <>
        <label className="field">Araç türü<select value={f.type} onChange={(e) => put({ type: e.target.value, brand: '', series: '', catalog_id: null })}>{uniq(catalog.map((c) => c.type)).map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="field">Marka<select value={f.brand} onChange={(e) => { const brand = e.target.value, d = brand === 'Diğer' ? ofType.find((c) => c.brand === 'Diğer') : undefined; put({ brand, series: d ? 'Diğer' : '', catalog_id: d?.id ?? null }); }}><option value="" disabled>Seç</option>{uniq(ofType.map((c) => c.brand)).map((b) => <option key={b} value={b}>{b === 'Diğer' ? 'Aracım listede yok' : b}</option>)}</select></label>
        {other ? <label className="field">Marka ve model<input value={f.custom_model} maxLength={40} placeholder="Lancia Delta Integrale" onChange={(e) => put({ custom_model: e.target.value })} /></label> : <div className="two">
          <label className="field">Seri<select disabled={!f.brand} value={f.series} onChange={(e) => { const m = ofBrand.filter((c) => c.series === e.target.value); put({ series: e.target.value, catalog_id: m.length === 1 ? m[0].id : null }); }}><option value="" disabled>Seç</option>{uniq(ofBrand.map((c) => c.series)).map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className="field">Kasa / model<select disabled={!f.series} value={f.catalog_id ?? ''} onChange={(e) => put({ catalog_id: Number(e.target.value) })}><option value="" disabled>Seç</option>{ofBrand.filter((c) => c.series === f.series).map((c) => <option key={c.id} value={c.id}>{c.model}</option>)}</select></label></div>}
        <div className="two"><label className="field">Yıl<input inputMode="numeric" maxLength={4} value={f.year} placeholder="1997" onChange={(e) => put({ year: e.target.value.replace(/\D/g, '') })} /></label>
          <label className="field">Motor / paket<input value={f.engine} maxLength={30} placeholder="320i" onChange={(e) => put({ engine: e.target.value })} /></label></div>
        <div className="two"><label className="field">Yakıt<select value={f.fuel} onChange={(e) => put({ fuel: e.target.value })}>{FUELS.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="field">Renk<input value={f.color} maxLength={24} placeholder="Avus mavisi" onChange={(e) => put({ color: e.target.value })} /></label></div>
        <label className="field">Konsept<select value={f.concept} onChange={(e) => put({ concept: e.target.value })}><option value="" disabled>Seç</option>{CONCEPTS.map((c) => <option key={c}>{c}</option>)}</select><small>Düelloda aynı konseptteki araçlarla eşleşirsin.</small></label>
      </>}

      {step === 1 && <><AreaSelect value={f.location_id} onChange={(location_id) => put({ location_id })} /><p className="soft">Açık adres istemiyoruz. Sergide yalnızca ilçe ve semt görünür.</p></>}

      {step === 2 && <>
        <fieldset><legend>Setup etiketleri</legend><div className="row tight">{TAGS.map((t) => <button type="button" key={t} className="pick" aria-pressed={f.tags.includes(t)} onClick={() => put({ tags: f.tags.includes(t) ? f.tags.filter((x) => x !== t) : [...f.tags, t] })}>{t}</button>)}</div></fieldset>
        {SETUP_GROUPS.map((g) => <label className="field" key={g}>{g}<textarea rows={2} maxLength={600} placeholder="Her satıra bir işlem" value={(f.setup[g] ?? []).join('\n')} onChange={(e) => put({ setup: { ...f.setup, [g]: e.target.value ? e.target.value.split('\n') : [] } })} /></label>)}
        <label className="field">Lakap (isteğe bağlı)<input value={f.nickname} maxLength={40} placeholder="Mavi Bela" onChange={(e) => put({ nickname: e.target.value })} /></label>
        <label className="field">Aracın hikayesi<textarea rows={5} maxLength={1500} placeholder="Nasıl aldın, ne yaptın, sırada ne var?" value={f.story} onChange={(e) => put({ story: e.target.value })} /></label>
      </>}

      {step === 3 && <>
        <p>3 ile 5 arasında fotoğraf ekle. İlk sıradaki kapak olur.</p>
        <ul className="shots">{shots.map((s, i) => <li key={s.key}><div className="frame"><img src={s.preview} alt={`${i + 1}. fotoğraf`} />{i === 0 && <span className="rank">Kapak</span>}</div>
          <select aria-label={`${i + 1}. fotoğrafın açısı`} value={s.angle} onChange={(e) => patch(s.key, { angle: e.target.value })}>{ANGLES.map((a) => <option key={a}>{a}</option>)}</select>
          <div className="row tight">{i > 0 && <><button className="link" onClick={() => move(i, 0)}>Kapak yap</button><button className="link" onClick={() => move(i, i - 1)} aria-label={`${i + 1}. fotoğrafı öne al`}>Öne al</button></>}<button className="link" onClick={() => setShots(shots.filter((x) => x !== s))}>Kaldır</button></div></li>)}</ul>
        {shots.length < 5 && <label className="btn alt file">{busy || 'Fotoğraf ekle'}<input type="file" accept="image/*" multiple disabled={Boolean(busy)} onChange={add} /></label>}
      </>}

      {step === 4 && <>
        <p>Plakanın üstünden parmağınla ya da fareyle geç. Kapatma telefonunda yapılır, açık plakalı fotoğraf bize hiç ulaşmaz.</p>
        {!fresh.length && <p className="panel">Yeni fotoğraf eklemedin; eskilerde plaka zaten kontrol edildi.</p>}
        {fresh.map((s) => <Plate key={s.key} n={shots.indexOf(s) + 1} s={s} patch={(x) => patch(s.key, x)} />)}
        <label className="check"><input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} /><span>Plaka gizliliğini kontrol ettim, görsellerin ve aracın bana ait olduğunu beyan ediyorum.</span></label>
      </>}

      {step === 5 && row && <>
        <div className="card summary"><div className="frame">{shots[0].blob ? <PlateEditor src={shots[0].blob} masks={shots[0].masks} kind="strip" onAdd={() => {}} /> : <img src={shots[0].preview} alt="" />}</div>
          <div className="body"><h3>{title({ ...row, custom_model: f.custom_model, year: Number(f.year), engine: f.engine })}</h3>{f.nickname && <span className="soft">“{f.nickname}”</span>}<span className="soft sm">{area?.district} / {area?.area}</span><span className="row"><span className="chip">{f.concept}</span></span><span className="sm">{f.tags.join(' • ')}</span><span className="sm">{shots.length} fotoğraf</span></div></div>
        <p>Moderatör en geç 24 saat içinde bakar. Onaylandığı an sergin yayına girer.</p>
      </>}

      <div className="row between wizard-foot">{step > 0 ? <button className="btn alt" disabled={Boolean(busy)} onClick={() => { setStep(step - 1); scrollTo(0, 0); }}>Geri</button> : <span />}
        <button className="btn" disabled={Boolean(busy)} onClick={next}>{busy || (step === 5 ? 'Onaya gönder' : 'Devam et')}</button></div>
    </div>
  );
}

function Plate({ n, s, patch }: { n: number; s: Shot; patch: (x: Partial<Shot>) => void }) {
  const [kind, setKind] = useState<Mask['kind']>('strip');
  return (
    <section className="stack small">
      <div className="row between"><h3>{n}. fotoğraf · {s.angle}</h3><span className={`state ${s.masks.length || s.noPlate ? 'ok' : ''}`}>{s.masks.length ? 'Kapatıldı' : s.noPlate ? 'Plaka yok' : 'Kontrol bekliyor'}</span></div>
      <PlateEditor src={s.blob!} masks={s.masks} kind={kind} onAdd={(m) => patch({ masks: [...s.masks, m], noPlate: false })} />
      <div className="row"><div className="segments"><button type="button" aria-pressed={kind === 'strip'} onClick={() => setKind('strip')}>GRID şeridi</button><button type="button" aria-pressed={kind === 'blur'} onClick={() => setKind('blur')}>Bulanıklaştır</button></div>{s.masks.length > 0 && <button type="button" className="link" onClick={() => patch({ masks: s.masks.slice(0, -1) })}>Geri al</button>}</div>
      {!s.masks.length && <label className="check"><input type="checkbox" checked={s.noPlate} onChange={(e) => patch({ noPlate: e.target.checked })} /><span>Bu fotoğrafta plaka görünmüyor</span></label>}
    </section>
  );
}
