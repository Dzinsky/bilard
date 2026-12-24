// Adres projektu Supabase i klucz publishable. Klucz jest z założenia publiczny:
// pozwala tylko oglądać, a zapis wymaga kodu klubu (supabase/schema.sql).
// Puste = aplikacja działa bez bazy, na danych z tego urządzenia.
export const CLOUD_URL: string = import.meta.env.VITE_CLOUD_URL ?? ''
export const CLOUD_KEY: string = import.meta.env.VITE_CLOUD_KEY ?? ''
