// Fotoğraf hazırlama tamamen cihazda yapılır: açık plakalı dosya sunucuya gitmez.
// Yeniden çizildiği için konum gibi EXIF bilgileri de silinir.
export type Mask = { x: number; y: number; w: number; h: number; kind: 'strip' | 'blur' }; // 0-1 oranları

async function decode(file: Blob): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try { await img.decode(); } catch { throw new Error('Bu fotoğraf açılamadı. JPEG ya da PNG dene.'); } finally { setTimeout(() => URL.revokeObjectURL(img.src), 1000); }
  return img;
}

export function drawMask(ctx: CanvasRenderingContext2D, m: Mask) {
  const { width: W, height: H } = ctx.canvas;
  const x = Math.floor(m.x * W), y = Math.floor(m.y * H), w = Math.ceil(m.w * W), h = Math.ceil(m.h * H);
  if (w < 1 || h < 1) return;
  if (m.kind === 'strip') {
    ctx.fillStyle = '#111'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.min(h * 0.6, w * 0.25)}px "Archivo Variable", Arial`;
    ctx.fillText('GRID', x + w / 2, y + h / 2 + h * 0.03);
    return;
  }
  // Bulanıklık geri çözülemesin diye bölge önce 5×2 renge indirilir, sonra büyütülür.
  const s = document.createElement('canvas'); s.width = 5; s.height = 2;
  const c = s.getContext('2d')!; c.imageSmoothingQuality = 'high';
  c.drawImage(ctx.canvas, x, y, w, h, 0, 0, 5, 2);
  ctx.imageSmoothingEnabled = true; ctx.drawImage(s, 0, 0, 5, 2, x, y, w, h);
}

async function render(img: HTMLImageElement, max: number, quality: number, masks: Mask[]): Promise<Blob> {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, c.width, c.height);
  masks.forEach((m) => drawMask(ctx, m));
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', quality));
  if (!blob) throw new Error('Fotoğraf hazırlanamadı.');
  return blob;
}

/** Seçilen dosyayı çalışma boyutuna indirir; büyük telefon fotoğrafları belleği doldurmasın. */
export async function open(file: File): Promise<Blob> {
  const img = await decode(file);
  if (Math.max(img.naturalWidth, img.naturalHeight) < 700) throw new Error('Fotoğraf çok küçük. En az 700 piksel genişliğinde olmalı.');
  return render(img, 1600, 0.92, []);
}
export async function finish(source: Blob, masks: Mask[]): Promise<{ full: Blob; thumb: Blob }> {
  const img = await decode(source);
  return { full: await render(img, 1600, 0.82, masks), thumb: await render(img, 640, 0.78, masks) };
}
