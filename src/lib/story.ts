import { photoUrl } from './supabase.ts';
import { badge } from './text.ts';
import { title, type Card } from './types.ts';

/** Instagram ve TikTok Story için 1080 × 1920 görsel. */
export async function storyImage(c: Card, photo: string, link: string): Promise<Blob> {
  const img = new Image(); img.crossOrigin = 'anonymous'; img.src = photoUrl(photo);
  await Promise.all([img.decode(), document.fonts.load('900 80px "Archivo Variable"')]);
  const k = document.createElement('canvas'); k.width = 1080; k.height = 1920;
  const x = k.getContext('2d')!;
  const text = (t: string, px: number, y: number, color = '#fff', weight = 800) => {
    x.fillStyle = color;
    do { x.font = `${weight} ${px}px "Archivo Variable", Arial`; px -= 4; } while (x.measureText(t).width > 920 && px > 24);
    x.fillText(t, 80, y);
  };
  x.fillStyle = '#1d1f22'; x.fillRect(0, 0, 1080, 1920);
  text('GRID', 84, 250, '#fff', 900);
  const W = 920, H = 860, s = Math.max(W / img.naturalWidth, H / img.naturalHeight), w = W / s, h = H / s;
  x.drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2, w, h, 80, 340, W, H);
  // Start çizgisi
  x.strokeStyle = '#fff'; x.lineWidth = 18; x.beginPath(); x.moveTo(62, 1230); x.lineTo(62, 322); x.lineTo(1018, 322); x.lineTo(1018, 1230); x.stroke();
  text(badge(c), 104, 1350, '#ff5a4d', 900);
  text(title(c), 58, 1440);
  text(`${c.district} / ${c.area}`, 42, 1505, '#d9dcdf', 500);
  x.fillStyle = '#c21a25'; x.beginPath(); x.roundRect(80, 1570, 920, 130, 14); x.fill();
  x.textAlign = 'center'; x.fillStyle = '#fff'; x.font = '800 60px "Archivo Variable", Arial'; x.fillText('Bana oy ver', 540, 1656); x.textAlign = 'left';
  text(link.replace(/^https?:\/\//, ''), 34, 1770, '#d9dcdf', 500);
  return new Promise((ok, no) => k.toBlob((b) => (b ? ok(b) : no(new Error('Görsel hazırlanamadı.'))), 'image/jpeg', 0.9));
}
