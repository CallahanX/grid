import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** Anahtarlar girilmeden yayınlanırsa site boş sayfa yerine açıklama gösterir. */
export const configured = Boolean(url && key);

// Adres çubuğundaki # sayfa yolu için kullanılır, bu yüzden Google dönüşü ?code= ile gelir (PKCE).
export const db = createClient(url || 'http://localhost', key || 'yok', { auth: { flowType: 'pkce', detectSessionInUrl: true } });

export const photoUrl = (path: string) => db.storage.from('photos').getPublicUrl(path).data.publicUrl;

/** Sunucudan gelen Türkçe mesajları olduğu gibi, teknik hataları sade biçimde gösterir. */
export function message(e: unknown): string {
  const x = e as { code?: string; message?: string; status?: number };
  if (x?.code === 'P0001' && x.message) return x.message;
  if (x?.code === '23505') return 'Bu ad başka bir garajda kullanılıyor.';
  if (x?.code === '23514') return 'Yazdıklarından biri izin verilen biçimde değil.';
  if (x?.status === 429) return 'Çok sık denedin. Bir dakika sonra yeniden dene.';
  if (x?.code === 'otp_expired') return 'Kod yanlış ya da süresi dolmuş.';
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'İnternet bağlantın yok.';
  console.error(e);
  return 'Bir sorun oldu. Biraz sonra yeniden dene.';
}

export async function rpc<T>(name: string, args: object = {}): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data as T;
}
