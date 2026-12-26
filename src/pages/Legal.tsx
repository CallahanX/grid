import type { ReactNode } from 'react';

// Yayından önce doldurulacak bilgiler. Boşken metinlerde açıkça "eklenecek" yazar.
const OWNER = import.meta.env.VITE_LEGAL_OWNER || '(veri sorumlusunun adı eklenecek)';
const CONTACT = import.meta.env.VITE_LEGAL_EMAIL || '(iletişim e-postası eklenecek)';

const PAGES: Record<string, { title: string; body: ReactNode }> = {
  kurallar: { title: 'Grid kuralları', body: <>
    <h2>Sergi açarken</h2><ul><li>Araç senin olmalı ya da sahibinden izin almış olmalısın.</li><li>Fotoğrafları sen çekmiş olmalısın. İnternetten alınmış görsel reddedilir.</li><li>Plaka kapalı olmalı. Başka araçların plakaları ve tanınan yüzler de görünmemeli.</li><li>Doğru konsepti seç; adil düellonun temeli bu.</li><li>GRID satış sitesi değildir. Fiyat, takas ve satış çağrısı yazma.</li></ul>
    <h2>Oy verirken</h2><ul><li>Aynı eşleşmeye bir kez oy verilir. Kendi aracının olduğu düelloda oy veremezsin.</li><li>Sahte hesapla ya da toplu oylama yasaktır. Şüpheli oylar puana katılmaz.</li><li>Güçlü bir rakibi yenmek, zayıf bir rakibi yenmekten daha çok puan kazandırır.</li></ul>
    <h2>Sokakta</h2><p>Trafiği tehlikeye atan sürüş, yarış ve drift görüntüleri yayınlanmaz.</p>
    <h2>Moderasyon</h2><p>Her sergi yayına girmeden önce incelenir. Hedefimiz 24 saat içinde yanıt vermek. Reddedilen sergi sebebiyle birlikte sana döner; düzeltip yeniden gönderebilirsin.</p></> },
  gizlilik: { title: 'Gizlilik ve KVKK aydınlatma metni', body: <>
    <p>Bu metin 6698 sayılı Kişisel Verilerin Korunması Kanunu’nun 10. maddesi kapsamında hazırlanmıştır.</p>
    <h2>Veri sorumlusu</h2><p>{OWNER}. İletişim: {CONTACT}</p>
    <h2>Hangi verileri işliyoruz</h2><ul><li>E-posta adresin: giriş kodu göndermek için.</li><li>Kullanıcı adın, görünen adın, ilçe ve semtin, Instagram adın: garajını göstermek için.</li><li>Araç bilgilerin ve fotoğrafların: sergini yayınlamak için.</li><li>Oyların ve takip ettiklerin: sıralamayı hesaplamak ve sahte oyu önlemek için.</li><li>IP adresi gibi bağlantı kayıtları: güvenlik için.</li></ul>
    <h2>Herkese görünenler</h2><p>Garaj bilgilerin ve onaylanan sergilerin herkese açıktır. E-posta adresin ve hangi araca oy verdiğin diğer üyelere gösterilmez. Moderatörler oy kayıtlarını sahte oy incelemesi için görebilir.</p>
    <h2>Plaka</h2><p>Plakayı kapatma işlemi cihazında yapılır. Fotoğrafın kapatılmamış hâli ve konum bilgisi sunucularımıza gönderilmez.</p>
    <h2>Hukuki sebep ve aktarım</h2><p>Verilerin, üyelik sözleşmesinin kurulması ve ifası ile meşru menfaat sebeplerine dayanarak elektronik ortamda toplanır. Barındırma, veritabanı ve e-posta hizmeti sağlayıcılarımızın sunucuları yurt dışında olabilir. Verilerini reklam amacıyla kimseye satmayız.</p>
    <h2>Saklama ve silme</h2><p>Garajım sayfasındaki “Hesabımı sil” ile profilini, sergilerini, fotoğraflarını ve oylarını istediğin an silebilirsin.</p>
    <h2>Hakların</h2><p>Kanun’un 11. maddesi uyarınca verilerine erişme, düzeltme, silme ve işlemeye itiraz etme haklarına sahipsin. Başvurunu {CONTACT} adresine yapabilirsin.</p>
    <h2>Çerezler</h2><p>Reklam ya da izleme çerezi kullanmıyoruz. Tarayıcında yalnızca oturumun, tamamlanmamış sergi taslağın ve görünüm tercihin saklanır.</p></> },
  kosullar: { title: 'Kullanım koşulları', body: <>
    <p>GRID’i kullanarak bu koşulları ve Grid kurallarını kabul edersin.</p>
    <h2>İçeriğin</h2><p>Yüklediğin fotoğraf ve yazıların hakları sende kalır. Sergini sitede göstermemiz ve paylaşım görsellerinde kullanmamız için bize ücretsiz, sınırlı bir kullanım izni verirsin. Sergini sildiğinde bu izin sona erer.</p>
    <h2>Sorumluluğun</h2><p>Yüklediğin içeriğin sana ait olduğunu ve kimsenin hakkını ihlal etmediğini beyan edersin. Yanlış beyandan sen sorumlusun.</p>
    <h2>Yayından kaldırma</h2><p>Kurallara aykırı sergileri kaldırabilir, kötüye kullanılan hesapları kapatabiliriz. Hakkının ihlal edildiğini düşünüyorsan sergideki “Sorun bildir” düğmesini kullan ya da {CONTACT} adresine yaz.</p>
    <h2>Sıralama ve oylar</h2><p>Puanlar eğlence amaçlıdır; aracın değeri ya da teknik durumu hakkında bir değerlendirme değildir.</p>
    <h2>Hizmet</h2><p>GRID, geliştirme aşamasında olan bir girişim fikridir ve henüz aktif bir hizmet değildir. Kesinti olabilir, özellikler değişebilir.</p></> },
};

export default function Legal({ page }: { page: string }) {
  const p = PAGES[page];
  return <article className="wrap narrow legal"><h1>{p.title}</h1>{p.body}</article>;
}
