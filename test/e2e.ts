// Gerçek tarayıcıyla baştan sona deneme. Önce: supabase start, node test/demo.ts, npm run build, npm run preview
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { admin } from './helpers.ts';

const BASE = 'http://127.0.0.1:5173/grid/', OUT = 'test-results/';
process.on('uncaughtException', async (e) => { console.log(String(e).split('\n').slice(0, 4).join('\n')); for (const c of browser?.contexts() ?? []) for (const x of c.pages()) console.log('---', x.url(), '\n', (await x.locator('body').innerText().catch(() => '')).slice(0, 700)); console.log(problems.join('\n')); process.exit(1); });
mkdirSync(OUT, { recursive: true });
const problems: string[] = [];
let browser: Awaited<ReturnType<typeof chromium.launch>>;
const check = (ok: unknown, what: string) => { console.log(ok ? '  ok ' : '  HATA ', what); if (!ok) problems.push(what); };
browser = await chromium.launch();
async function open(name: string, width: number, height: number, userAgent?: string) {
  const c = await browser.newContext({ viewport: { width, height }, hasTouch: width < 700, userAgent, locale: 'tr-TR' });
  const p = await c.newPage(); p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  // Hesap silindikten sonraki çıkış isteği 403 döner; beklenen durum.
  p.on('console', (m) => { if (m.type() === 'error' && !(m.text().includes('403') && m.location().url.includes('/logout'))) problems.push(`${name} konsol: ${m.text()}`); });
  return p;
}
const goto = (p: Page, path: string) => p.goto(BASE + '#' + path);
const shot = (p: Page, n: string) => p.screenshot({ path: `${OUT}${n}.png` });
async function code(email: string): Promise<string> {
  for (let i = 0; i < 30; i++) {
    const r = await (await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent('to:' + email)}`)).json() as { messages: { ID: string }[] };
    if (r.messages[0]) { const m = await (await fetch(`http://127.0.0.1:54324/api/v1/message/${r.messages[0].ID}`)).json() as { Text: string; Subject: string }; return m.Subject.match(/\d{6}/)![0]; }
    await new Promise((x) => setTimeout(x, 200));
  }
  throw new Error('Kod e-postası gelmedi');
}
async function login(p: Page, email: string) {
  await p.getByLabel('E-posta').fill(email); await p.getByRole('button', { name: 'Kod gönder' }).click();
  await p.getByLabel('6 haneli kod').waitFor();
  await p.getByLabel('6 haneli kod').fill(await code(email)); await p.getByRole('button', { name: 'Giriş yap' }).click();
}

const tag = Date.now().toString(36), email = `e2e-${tag}@test.local`, modEmail = `mod-${tag}@test.local`;
const TIKTOK = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_35 BytedanceWebview';
const p = await open('telefon', 390, 844, TIKTOK);

console.log('Ziyaretçi oylaması');
await goto(p, '/'); await p.locator('.side').first().waitFor(); await p.waitForTimeout(500); await shot(p, 'm-ana');
await goto(p, '/kafa-kafaya');
for (let i = 0; i < 3; i++) {
  await p.locator('.side').first().click(); await p.locator('.percent').first().waitFor();
  if (!i) { await p.waitForTimeout(600); await shot(p, 'm-duello'); }
  await p.getByRole('button', { name: 'Sonraki eşleşme' }).click(); await p.locator('.side').first().waitFor();
}
await p.locator('.side').first().click(); await p.getByRole('heading', { name: 'Oyların sayılsın' }).waitFor(); await shot(p, 'm-giris');
check(await p.getByRole('button', { name: /Google/ }).count() === 0, 'TikTok içinde Google düğmesi yok');
await login(p, email); await p.waitForURL('**/#/kafa-kafaya');
await p.getByText('3 oyun hesabına işlendi.').waitFor();
const me = (await admin.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === email)!;
check((await admin.from('votes').select('id').eq('voter_id', me.id)).data?.length === 3, 'bekleyen 3 oy girişten sonra veritabanında');

console.log('Profil');
await goto(p, '/garajim'); await p.getByRole('button', { name: 'Profili düzenle' }).first().click();
await p.getByLabel('Görünen ad').fill('Deneme Garajı'); await p.getByLabel('Kullanıcı adı').fill('deneme.' + tag);
await p.getByLabel('İlçe').selectOption('Yenimahalle'); await p.getByLabel('Semt').selectOption({ label: 'Batıkent' });
await p.getByLabel('Instagram').fill('https://www.instagram.com/deneme.garaj/?x=1'); await p.getByRole('button', { name: 'Kaydet' }).click();
await p.getByRole('heading', { name: 'Deneme Garajı' }).waitFor();
await p.getByRole('button', { name: 'Kod al' }).click(); await p.getByText(/^GRID-\d{4}$/).waitFor(); await p.getByRole('button', { name: 'Doğrulama talebi gönder' }).click(); await p.getByText('Talebin sırada').waitFor();

console.log('Sergi Aç');
const car = await browser.newPage({ viewport: { width: 1200, height: 750 } });
await car.setContent('<style>body{margin:0;background:#789}div{position:absolute;left:480px;top:400px;width:240px;height:60px;background:#fff;font:bold 40px/60px Arial;text-align:center}</style><div>06 GRD 06</div>');
const plate = await car.screenshot({ type: 'jpeg', quality: 90 }); await car.close();
await goto(p, '/sergi-ac'); await p.getByLabel('Marka').selectOption('BMW'); await p.getByLabel('Seri').selectOption('3 Serisi'); await p.getByLabel('Kasa / model').selectOption({ label: 'E46' });
const cont = p.getByRole('button', { name: 'Devam et' });
await cont.click(); check(await p.getByRole('heading', { name: 'Aracın' }).isVisible(), 'eksik bilgiyle ilerlemiyor');
await p.getByLabel('Yıl').fill('2003'); await p.getByLabel('Motor / paket').fill('320Ci'); await p.getByLabel('Renk').fill('Gümüş'); await p.getByLabel('Konsept').selectOption('Alman'); await shot(p, 'm-ac1');
await cont.click(); check(await p.getByLabel('Semt').inputValue() !== '', 'semt profilden geldi'); await cont.click();
await p.getByRole('button', { name: 'Coilover' }).click(); await p.getByLabel('Süspansiyon & Jant').fill('Coilover\n18 inç jant'); await p.getByLabel('Aracın hikayesi').fill('Deneme hikayesi.\nİkinci satır.'); await cont.click();
await p.locator('input[type=file]').setInputFiles([1, 2, 3].map((n) => ({ name: `f${n}.jpg`, mimeType: 'image/jpeg', buffer: plate })));
await p.getByAltText('3. fotoğraf').waitFor(); await cont.click();
await cont.click(); check(await p.getByRole('heading', { name: 'Plakanı gizle' }).isVisible(), 'plaka kapanmadan ilerlemiyor');
for (let i = 0; i < 3; i++) {
  const c = p.locator('.plate').nth(i); await c.scrollIntoViewIfNeeded();
  if (i === 1) await p.getByRole('button', { name: 'Bulanıklaştır' }).nth(1).click();
  const b = (await c.boundingBox())!;
  await p.mouse.move(b.x + b.width * 0.38, b.y + b.height * 0.52); await p.mouse.down(); await p.mouse.move(b.x + b.width * 0.62, b.y + b.height * 0.63, { steps: 4 }); await p.mouse.up();
}
await p.getByText('Plaka gizliliğini kontrol ettim').click(); await shot(p, 'm-plaka'); await cont.click(); await p.waitForTimeout(300); await shot(p, 'm-kontrol');
await p.getByRole('button', { name: 'Onaya gönder' }).click(); await p.getByText('Onay bekliyor').waitFor({ timeout: 20000 }); await shot(p, 'm-garaj');
const ex = (await admin.from('exhibits').select('id, status, exhibit_photos(path, thumb)').eq('owner_id', me.id).single()).data!;
check(ex.status === 'pending' && ex.exhibit_photos.length === 3, 'sergi onay bekliyor, 3 fotoğraf yüklendi');
for (const [i, f] of (ex.exhibit_photos as { path: string; thumb: string }[]).entries()) writeFileSync(`${OUT}yuklenen-${i}.jpg`, Buffer.from(await (await admin.storage.from('photos').download(i === 2 ? f.thumb : f.path)).data!.arrayBuffer()));

console.log('Moderatör');
const m = await open('masaüstü', 1280, 860); await goto(m, '/giris'); await login(m, modEmail); await m.getByRole('button', { name: 'Çıkış yap' }).waitFor();
await goto(m, '/yonetim'); check(await m.getByText('Bu sayfa moderatörlere açık').isVisible().catch(() => false) || await m.getByRole('heading', { name: /moderatörlere/ }).waitFor().then(() => true), 'üye moderatör panelini göremiyor');
const modId = (await admin.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === modEmail)!.id;
await admin.from('profiles').update({ role: 'moderator' }).eq('id', modId); await m.reload();
const art = m.locator('article', { hasText: 'deneme.' + tag }); await art.waitFor(); await m.waitForTimeout(500); await shot(m, 'd-yonetim');
await art.getByRole('button', { name: 'Onayla' }).click(); await m.getByText('Yayında. Vitrine').waitFor();
await m.getByRole('button', { name: /Instagram/ }).click(); await m.locator('article', { hasText: 'deneme.garaj' }).first().getByRole('button', { name: 'Onayla' }).click(); await m.getByText('Rozet verildi.').waitFor();
await m.getByRole('button', { name: 'İstatistik' }).click(); await m.waitForTimeout(300); await shot(m, 'd-istatistik');

console.log('Yayın sonrası');
await goto(p, `/sergi/${ex.id}`); await p.getByRole('heading', { name: '2003 BMW 320Ci — E46' }).waitFor(); check(await p.getByText('Onaylı Garaj').first().isVisible(), 'rozet sergide görünüyor');
await p.getByRole('button', { name: 'Oy iste / paylaş' }).click(); await p.getByAltText('Story görseli önizlemesi').waitFor(); await p.waitForTimeout(300); await shot(p, 'm-paylas');
await goto(p, '/garajim'); await p.getByText('Sergin onaylandı ve yayına girdi.').waitFor();
await goto(m, '/sergiler'); await m.locator('.grid .card').first().waitFor(); await m.waitForTimeout(400); await shot(m, 'd-sergiler');
await m.getByLabel('Ara', { exact: true }).fill('batikent bmw'); await m.keyboard.press('Enter'); await m.getByText(/“batikent bmw” araması/).waitFor(); await m.waitForTimeout(500); check(await m.locator('.grid .card').count() === 3, 'arama: batikent bmw 3 sergi buldu');
await goto(m, '/sergiler'); const tree = m.locator('.side-tree');
for (const n of ['Otomobil', 'BMW', '3 Serisi', 'E36']) await tree.getByRole('button', { name: new RegExp(`^${n}\\s*\\d*$`) }).click();
await m.getByRole('heading', { name: 'E36', exact: true }).waitFor(); await m.waitForTimeout(500); await shot(m, 'd-agac'); check(m.url().includes('model=E36'), 'ağaç adrese yansıyor');
await m.locator('.grid .card').first().click(); await m.getByText('Grid Karnesi').waitFor(); await m.waitForTimeout(500); await shot(m, 'd-detay');
await m.getByRole('button', { name: 'Takip et' }).click(); await m.getByRole('button', { name: 'Takibi bırak' }).waitFor();
await m.getByRole('button', { name: 'Bu sergide sorun bildir' }).click(); await m.getByText('Yanlış kategori').click(); await m.getByRole('button', { name: 'Bildir', exact: true }).click(); await m.getByText('Bildirimin moderatöre ulaştı.').waitFor();
await m.locator('.gallery button').first().click(); await m.getByRole('button', { name: 'Sonraki' }).click(); await m.getByText('2/3').last().waitFor(); await m.keyboard.press('Escape');
await goto(m, '/siralama'); await m.locator('.podium').waitFor(); await m.waitForTimeout(400); await shot(m, 'd-siralama');
await goto(m, '/siralama?tablo=bolge'); await m.locator('.podium').waitFor();
await goto(m, '/'); await m.locator('.side').first().waitFor(); await m.waitForTimeout(600); await shot(m, 'd-ana');
await goto(p, '/sergiler'); await p.locator('.card').first().waitFor(); await p.getByRole('button', { name: 'Filtrele' }).click(); await p.waitForTimeout(300); await shot(p, 'm-filtre'); await p.locator('dialog').getByRole('button', { name: /^Çankaya/ }).click(); await p.locator('dialog').getByRole('button', { name: /sergiyi göster/ }).click(); await p.getByRole('heading', { name: 'Çankaya', exact: true }).waitFor();
await goto(p, '/siralama'); await p.locator('.podium').waitFor(); await p.waitForTimeout(400); await shot(p, 'm-siralama');

console.log('Yayından kaldırma');
await goto(m, '/yonetim'); await m.getByRole('button', { name: /Raporlar/ }).click(); await m.getByRole('button', { name: 'Yayından kaldır' }).first().click(); await m.getByText('fotoğrafları kapandı').waitFor({ timeout: 15000 });
const gone = (await admin.from('exhibits').select('id, exhibit_photos(path)').eq('status', 'hidden').order('id', { ascending: false }).limit(1).single()).data!, file = (gone.exhibit_photos as { path: string }[])[0].path;
check((await admin.storage.from('photos').download(file)).error, 'kaldırılan fotoğraf açık depoda yok');
await m.getByRole('heading', { name: 'Kaldırılan sergiler' }).waitFor(); await m.waitForTimeout(500); await shot(m, 'd-kaldirilan');
check(await m.getByRole('button', { name: 'Fotoğrafları kapat' }).count() === 0, 'yarım kalan taşıma yok');
await m.getByRole('button', { name: 'Geri aç' }).first().click(); await m.getByText('Sergi yeniden yayında.').waitFor({ timeout: 15000 });
check(!(await admin.storage.from('photos').download(file)).error, 'geri açılınca fotoğraf döndü');

console.log('Dar ekranda taşma');
const n = await open('dar', 360, 740);
for (const r of ['/', '/sergiler', `/sergi/${ex.id}`, '/kafa-kafaya', '/siralama', '/giris', '/kurallar', '/gizlilik', `/garaj/deneme.${tag}`]) { await goto(n, r); await n.waitForTimeout(500); const o = await n.evaluate(() => document.documentElement.scrollWidth - innerWidth); check(o <= 0, `${r} taşmıyor`); }
await p.setViewportSize({ width: 360, height: 740 });
for (const r of ['/garajim', '/sergi-ac', `/sergi-duzenle/${ex.id}`]) { await goto(p, r); await p.waitForTimeout(500); check(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${r} taşmıyor`); }

console.log('Hesap silme');
await goto(p, '/garajim'); await p.getByRole('button', { name: 'Hesabımı sil' }).click(); await p.getByRole('button', { name: /Evet, kalıcı/ }).click(); await p.getByRole('heading', { name: 'Önce giriş yap' }).waitFor();
check(!(await admin.from('profiles').select('id').eq('id', me.id)).data?.length, 'hesap silindi');
check(!(await admin.storage.from('photos').list(me.id)).data?.length, 'fotoğraf dosyaları silindi');

await browser.close();
console.log(problems.length ? `\n${problems.length} sorun:\n` + problems.join('\n') : '\nHepsi geçti.');
process.exit(problems.length ? 1 : 0);
