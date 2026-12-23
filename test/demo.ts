// Yerel veritabanını örnek araçlarla doldurur: node test/demo.ts
// Araçlar, garajlar ve oylar uydurmadır; canlı siteye yüklenmez (helpers.ts yalnızca yerele izin verir).
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { admin, photos, user, type TestUser } from './helpers.ts';

type Car = { id: number; tur: string; marka: string; seri: string; model: string; yil: number; motor: string; yakit: string; renk: string; konsept: string; ilce: string; semt: string; lakap: string; etiket: string[]; setup: object; hikaye: string; garaj: string; onay: number };
const MODEL: Record<string, [string, string]> = { VTI: ['Civic', 'EK / VTI'], '1.6': ['Şahin', '1.6'], '200': ['W123', 'W123'], Mk3: ['Leon', '5F'] };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 750 } });
await page.setContent('<style>body{margin:0}svg{width:1200px;height:750px;display:block}</style><div id="x"></div>');
await page.addScriptTag({ content: readFileSync(new URL('./fixtures/drawings.js', import.meta.url), 'utf8') });
await page.addScriptTag({ content: readFileSync(new URL('./fixtures/cars.js', import.meta.url), 'utf8') });
const cars = await page.evaluate('ARAC') as Car[];
const shot = async (js: string) => { await page.evaluate(`document.getElementById('x').innerHTML=${js}`); return page.screenshot({ type: 'jpeg', quality: 80 }); };

const mod = await user('moderator');
await admin.from('profiles').update({ role: 'moderator', username: 'moderator' }).eq('id', mod.id);
const { data: catalog } = await admin.from('catalog').select('*').limit(1000);
const { data: locations } = await admin.from('locations').select('*');
const owners: TestUser[] = [], ids: number[] = [];
for (const [i, c] of cars.entries()) {
  const u = await user('demo' + i); owners.push(u);
  const place = locations!.find((l) => l.district === c.ilce && l.area === c.semt)!;
  await admin.from('profiles').update({ username: c.garaj, instagram: null, location_id: place.id, verified: Boolean(c.onay) }).eq('id', u.id);
  const [series, model] = MODEL[c.model] ?? [c.seri, c.model];
  const row = catalog!.find((x) => x.brand === c.marka && x.series === series && x.model === model) ?? catalog!.find((x) => x.brand === c.marka && x.model === model);
  if (!row) throw new Error(`Katalogda yok: ${c.marka} ${c.seri} ${c.model}`);
  const pics = [];
  for (const js of [`yan(ARAC[${i}])`, `arka(ARAC[${i}])`, `yan(ARAC[${i}],'30 105 165 103')`]) pics.push((await photos(u, 1, await shot(js)))[0]);
  const { data, error } = await u.db.rpc('submit_exhibit', { p: { catalog_id: row.id, concept: c.konsept, location_id: place.id, year: c.yil, engine: c.motor, fuel: c.yakit, color: c.renk, nickname: c.lakap, story: c.hikaye, tags: c.etiket, setup: c.setup, declared: true }, p_photos: pics.map((p, k) => ({ ...p, angle: ['Yan', 'Arka', 'Jant / Duruş'][k] })) });
  if (error) throw error;
  ids.push(data);
  if (i < 14) await mod.db.rpc('review_exhibit', { p_id: data, p_approve: true });
}
await browser.close();
// Biraz oy: küçük numaralı araçlar daha sık kazanır.
await Promise.all(owners.slice(0, 8).map(async (u, k) => {
  for (let i = 0; i < 14; i++) { const a = (i * 5 + k) % 14, b = (i * 3 + k * 2 + 1) % 14; if (a !== b && a !== k && b !== k) await u.db.rpc('cast_vote', { p_winner: ids[Math.min(a, b)], p_loser: ids[Math.max(a, b)] }); }
}));
console.log(`${ids.length} örnek sergi hazır. Moderatör: ${mod.email}`);
