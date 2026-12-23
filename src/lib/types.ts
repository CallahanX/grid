export const CONCEPTS = ['Stance / Basık', 'JDM / Asya', 'Alman', 'Yerli / Tofaş', 'Klasik', 'Ses Sistemi', 'Stok & Temiz'] as const;
export const TAGS = ['Air Süspansiyon', 'Coilover', 'Jant', 'Bodykit', 'Kaplama / Boya', 'Egzoz', 'Yazılım / Stage', 'Ses Sistemi', 'İç Tasarım'] as const;
export const SETUP_GROUPS = ['Dış Görünüm', 'Süspansiyon & Jant', 'Motor & Yazılım', 'İç Mekan', 'Ses Sistemi'] as const;
export const FUELS = ['Benzin', 'Dizel', 'Benzin + LPG', 'Hibrit', 'Elektrik'] as const;
export const ANGLES = ['Dış', 'Ön', 'Arka', 'Yan', 'Jant / Duruş', 'İç Mekan', 'Motor'] as const;
export const REJECT_REASONS = ['Plaka açık', 'Düşük kalite / yetersiz fotoğraf', 'İnternetten alınmış şüpheli görsel', 'Yanlış kategori', 'Uygunsuz içerik'] as const;
export const REPORT_REASONS = ['Açık plaka', 'Çalıntı fotoğraf', 'Yanlış kategori', 'Uygunsuz içerik'] as const;
/** Bölge, konsept ve model sıralaması en az bu kadar sergiyle açılır. */
export const RANK_MIN = 3;

export type Status = 'pending' | 'approved' | 'rejected' | 'hidden' | 'withdrawn';
export type CatalogRow = { id: number; type: string; brand: string; series: string; model: string };
export type LocationRow = { id: number; city: string; district: string; area: string };
export type Photo = { path: string; thumb: string; angle: string; position: number };
export type Setup = Partial<Record<string, string[]>>;

type Vehicle = { type: string; brand: string; series: string; model: string; custom_model: string | null; year: number; engine: string };
export type Card = Vehicle & {
  id: number; owner_id: string; concept: string; fuel: string; color: string; nickname: string; story: string; tags: string[]; setup: Setup;
  rating: number; vote_count: number; win_count: number; view_count: number; published_at: string;
  city: string; district: string; area: string; username: string; display_name: string; instagram: string | null; verified: boolean; cover: string;
} & Record<`${'rank' | 'total'}_${'city' | 'district' | 'area' | 'concept' | 'model'}`, number>;

/** Garajım ve moderatör ekranlarında, yayında olmayanlar dahil. */
export type Exhibit = {
  id: number; owner_id: string; catalog_id: number; custom_model: string | null; concept: string; location_id: number; year: number; engine: string;
  fuel: string; color: string; nickname: string; story: string; tags: string[]; setup: Setup; status: Status; reject_reason: string | null; submitted_at: string;
  catalog: CatalogRow; locations: LocationRow; exhibit_photos: Photo[]; profiles?: { username: string; instagram: string | null; verified: boolean };
};
export type Profile = { id: string; username: string; display_name: string; location_id: number | null; instagram: string | null; verified: boolean };
export type Facet = { type: string; brand: string; series: string; model: string; concept: string; city: string; district: string; area: string; n: number };
export type Duel = { a: Card; b: Card; pool: string };

export function title(v: Vehicle): string {
  if (v.brand === 'Diğer') return `${v.year} ${v.custom_model ?? ''}`.trim();
  // "320i", "200" gibi motor adları seriyi zaten anlatır: 1997 BMW 320i — E36
  if (/^(BMW|Mercedes-Benz)$/.test(v.brand) && /^([A-Z]{0,3} ?)?\d{2,3}/.test(v.engine) && !/^\d\.\d/.test(v.engine)) return `${v.year} ${v.brand} ${v.engine} — ${v.model}`;
  const model = v.model.startsWith(v.series) ? v.model : `${v.series} ${v.model}`;
  return `${v.year} ${v.brand} ${model}`;
}
