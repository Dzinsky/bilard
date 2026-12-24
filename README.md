# Bilard

Aplikacja do klubowych turniejów bilardowych (8-, 9- i 10-ball).

- **Mecz:** partie do X wygranych, limit czasu, shot clock włączany w dowolnej chwili
- **Turniej:** jeden trwający naraz, do 16 graczy, 4 grupy „każdy z każdym” (od 12 osób do wyboru 4 albo 2, poniżej zawsze 2), kolejność meczów i stoły, tabele, drabinka pucharowa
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

Zasady (`src/logic.ts`): po upływie czasu wygrywa prowadzący. Remis jest możliwy tylko w grupach. Drabinka nie ma limitu czasu.
Zwycięzca turnieju może zdobyć 30 pkt bez bonusów: mecz w drabince jest za 5, a reszta dzieli się po równo na mecze w grupie (4×4: 5, 4×3: 7,5, 2×6: 4, 2×5: 5, 2×4: 6,67).
Połowa punktów za wygraną (ćwierć na czas), połowa do podziału według wygranych partii; remis po połowie; walkower: wszystko dla rywala.
Te same punkty układają tabelę grupy i sumują się w czterech rankingach sezonu: 8-ball, 9-ball, 10-ball i wspólnym.
Domyślnie: 4 stoły, 8- i 10-ball do 3, 9-ball do 4. Z grupy wychodzą 2 osoby, na krzyż (A1–B2, B1–A2, C1–D2, D1–C2).
Każda grupa gra na swoim stole (A na 1, B na 2…). Gdy skończy, jej stół dostaje grupa z największą liczbą meczów.
Bonusy liczą się tylko do rankingów (`BONUSES` w `src/types.ts`): 8-ball: z kija +2; 9-ball: golden break +1, na 3 faule +1; 10-ball: z kija +2, na faule +1; feniks +2.
Feniks (wygrana od stanu do zera, gdy rywalowi brakowało jednej partii: 0:2 do 3, 0:3 do 4) rozpoznaje się sam z przebiegu meczu.
Meczu o 3. miejsce nie ma: przegrani z półfinałów dzielą 3. miejsce.
Rezygnacja: rozegrane mecze zostają, reszta to walkowery; przed drabinką miejsce zajmuje następna osoba z grupy.
Sezon: puchary za miejsca 1–3 w każdej odmianie, a pierwsza ósemka rankingu wspólnego gra w Masters.
O kolejności w grupie decydują: punkty, mecz bezpośredni, shoot-out.
