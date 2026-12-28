# GRID

> **Durum: girişim fikri, geliştirme aşamasında.** GRID henüz aktif bir hizmet değildir. Yayındaki site deneme sürümüdür.
>
> **Proje Sahibi:** Doğukan Özkan

Online otomobil fuarı ve araç oylama platformu fikri. Araç sahipleri otomobillerini satmak için değil sergilemek için ekler; ziyaretçiler "Kafa Kafaya" düellolarda oy verir ve semt sıralaması oluşur. Planlanan pilot bölge Ankara.

Deneme sürümü: https://callahanx.github.io/grid/

- **Arayüz:** React + Vite, GitHub Pages üzerinde (`/grid/`)
- **Arka uç:** Supabase (giriş, veritabanı, fotoğraf deposu, yetki kuralları)

## Canlıya alma

1. **Supabase projesi aç.** Bölge olarak Frankfurt seç.
2. **Veritabanını kur.** Bilgisayarda: `npx supabase login`, `npx supabase link --project-ref PROJE`, `npx supabase db push`. Alternatif: `supabase/migrations` içindeki dosyaları sırayla SQL Editor'de çalıştır.
3. **Giriş e-postasını ayarla.** Authentication > Emails bölümünde "Magic link" ve "Confirm signup" şablonlarına `supabase/templates/code.html` içeriğini yapıştır. SMTP Settings'e bir e-posta gönderim hizmeti ekle; Supabase'in kendi gönderimi yalnızca ekip adreslerine çalışır.
4. **Adresleri tanıt.** Authentication > URL Configuration: Site URL ve Redirect URL `https://callahanx.github.io/grid/`.
5. **GitHub ayarları.** Settings > Pages > Source: GitHub Actions. Settings > Secrets and variables > Actions > **Variables** altına ekle:

   | Ad | Değer |
   | --- | --- |
   | `VITE_SUPABASE_URL` | Proje adresi (girilmezse `deploy.yml` içindeki canlı proje kullanılır) |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_...` anahtarı (girilmezse `deploy.yml` içindeki kullanılır) |
   | `VITE_LEGAL_OWNER` | KVKK metnindeki veri sorumlusu |
   | `VITE_LEGAL_EMAIL` | KVKK başvuru e-postası |
   | `VITE_GOOGLE_LOGIN` | Google girişi kurulunca `1` |

   Gizli anahtarı (`sb_secret_...`) hiçbir yere ekleme.
6. **İlk moderatör.** Siteye bir kez giriş yap, sonra SQL Editor'de:

   ```sql
   update profiles set role = 'moderator' where id = (select id from auth.users where email = 'E-POSTAN');
   ```

`main` dalına her gönderim siteyi yeniden yayınlar. Kendi alan adına geçince `BASE_PATH=/` ile derle ve `index.html` içindeki `og:image` adresini değiştir.

## Bilgisayarda çalıştırma

Docker ve Node 22 gerekir.

```sh
npm install
npx supabase start      # yazdığı adres ve publishable anahtarı .env.local'e koy (.env.example'a bak)
npm run demo            # örnek araçlar, yalnızca yerele
npm run dev
```

Testler: `npm test` veritabanı kurallarını, `npm run build && npm run preview` açıkken `npm run test:e2e` siteyi gerçek tarayıcıyla dener. Giriş kodları yerelde http://127.0.0.1:54324 adresine düşer.

## Yeni il, semt ya da model

`locations` ve `catalog` tablolarına satır eklemek yeterli; kod değişmez. Arayüzdeki "Ankara" başlıkları ikinci il açılırken il seçimine dönüşmeli.

## Kurallar nerede?

- Kim neyi görebilir: `supabase/migrations/20261224000001_schema.sql`
- Yayın, oy, puan ve moderasyon: `supabase/migrations/20261224000002_functions.sql`
- Güvenlik düzeltmeleri (oy sınırı, kaldırılan fotoğraflar, hız sınırları): `supabase/migrations/20261226000001_security.sql`. Son hâli bu dosyadadır; oy ve onay işlevlerini burada yeniden tanımlar.
