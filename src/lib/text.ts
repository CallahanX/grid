import { RANK_MIN, type Card } from './types.ts';

const FROM = 'İIıŞşĞğÜüÖöÇçÂâ', TO = 'iiissgguuooccaa';
/** Veritabanındaki normalize_tr() ile aynı: "Batıkent" ve "batikent" eşleşir. */
export const normalize = (t: string) => [...t].map((c) => { const i = FROM.indexOf(c); return i < 0 ? c : TO[i]; }).join('').toLowerCase();

/** Batıkent → Batıkent’te, Çankaya → Çankaya’da */
export function at(place: string): string {
  const vowel = [...place.toLocaleLowerCase('tr')].reverse().find((c) => 'aeıioöuü'.includes(c)) ?? 'e';
  const hard = 'fstkçşhp'.includes(place.toLocaleLowerCase('tr').at(-1)!);
  return `${place}’${hard ? 't' : 'd'}${'aıou'.includes(vowel) ? 'a' : 'e'}`;
}

export function badge(c: Card): string {
  if (c.total_area >= RANK_MIN) return `${c.area} P${c.rank_area}`;
  if (c.total_district >= RANK_MIN) return `${c.district} P${c.rank_district}`;
  return `${c.city} P${c.rank_city}`;
}

export function ago(iso: string): string {
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3.6e6);
  return h < 1 ? 'Az önce geldi' : h < 48 ? `${h} saattir bekliyor` : `${Math.floor(h / 24)} gündür bekliyor`;
}

/** TikTok, Instagram gibi uygulamaların içindeki tarayıcılar. Google girişi burada çalışmaz. */
export const isInApp = (ua = navigator.userAgent) => /musical_ly|BytedanceWebview|TikTok|trill|Instagram|FBAN|FBAV|FB_IAB|Line\/|Snapchat|Twitter|; wv\)/i.test(ua);

export const pairKey = (a: number, b: number) => `${Math.min(a, b)}-${Math.max(a, b)}`;
