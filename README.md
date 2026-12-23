# Bilard

Aplikacja do klubowych turniejów bilardowych (8-, 9- i 10-ball).

- **Mecz:** partie do X wygranych, limit czasu, shot clock włączany w dowolnej chwili
- **Turniej:** jeden trwający naraz, do 16 graczy, 4 grupy „każdy z każdym” (poniżej 12 osób 2 grupy), kolejność meczów i stoły, tabele, drabinka pucharowa
- **Sezon:** ranking, wszystkie mecze, statystyki i pojedynki graczy

Dane są na razie zapisane na urządzeniu (Ustawienia → Pobierz kopię). Wspólna baza w Supabase: do zrobienia.

```bash
npm install
npm run dev     # podgląd
npm test        # testy logiki turnieju
npm run build   # wersja do publikacji
npx vite build --mode single --outDir dist-single   # cała aplikacja w jednym pliku HTML
```

Każdy push na `main` publikuje aplikację na GitHub Pages (`.github/workflows/pages.yml`).

Zasady (`src/logic.ts`): po upływie czasu wygrywa prowadzący, a przy remisie rozstrzyga następna partia.
O kolejności w grupie decydują: wygrane mecze, bilans partii, mecz bezpośredni.
