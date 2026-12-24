// Adres projektu Supabase i klucz publishable. Klucz jest z założenia publiczny:
// pozwala tylko oglądać, a zapis wymaga kodu klubu (supabase/schema.sql).
// Budowanie z pustym VITE_CLOUD_URL daje aplikację bez bazy, na danych z urządzenia (używane w testach).
export const CLOUD_URL: string = import.meta.env.VITE_CLOUD_URL ?? 'https://erohpagebthszkhrzppq.supabase.co'
export const CLOUD_KEY: string = import.meta.env.VITE_CLOUD_KEY ?? 'sb_publishable_2M-Ah6cNgCWr_U0ONe6UgQ_zTNEqnsa'
