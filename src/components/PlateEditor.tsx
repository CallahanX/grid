import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { drawMask, type Mask } from '../lib/photo.ts';

/** Fotoğrafın üstünde parmakla ya da fareyle dikdörtgen çizerek plaka kapatma. */
export function PlateEditor({ src, masks, kind, onAdd }: { src: Blob; masks: Mask[]; kind: Mask['kind']; onAdd: (m: Mask) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x: number; y: number } | null>(null);
  useEffect(() => {
    const i = new Image(), url = URL.createObjectURL(src);
    i.onload = () => setImg(i); i.src = url;
    return () => URL.revokeObjectURL(url);
  }, [src]);
  useEffect(() => {
    const c = canvas.current;
    if (!c || !img) return;
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext('2d')!;
    x.drawImage(img, 0, 0); masks.forEach((m) => drawMask(x, m));
  }, [img, masks]);
  const at = (e: PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(), lim = (v: number) => Math.min(1, Math.max(0, v)); return [lim((e.clientX - r.left) / r.width), lim((e.clientY - r.top) / r.height)]; };
  const box = drag && { x: Math.min(drag.x0, drag.x), y: Math.min(drag.y0, drag.y), w: Math.abs(drag.x - drag.x0), h: Math.abs(drag.y - drag.y0) };
  return (
    <div className="plate" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const [x, y] = at(e); setDrag({ x0: x, y0: y, x, y }); }}
      onPointerMove={(e) => { if (drag) { const [x, y] = at(e); setDrag({ ...drag, x, y }); } }}
      onPointerUp={() => { if (box && box.w > 0.015 && box.h > 0.008) onAdd({ ...box, kind }); setDrag(null); }} onPointerCancel={() => setDrag(null)}>
      <canvas ref={canvas} aria-label="Plaka kapatma alanı" role="img" />
      {box && <i style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} />}
    </div>
  );
}
