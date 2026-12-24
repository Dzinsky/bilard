# Na później

## Rezygnacja gracza w trakcie grup (do rozstrzygnięcia)

Na razie zakładamy, że nikt nie opuszcza turnieju w trakcie. Zdarza się to rzadko, ale trzeba do tego wrócić.

Problem: ktoś ma w grupie 3 mecze, gra 1 lub 2 i musi jechać. Co z jego meczami? O tym, kto zyska, decyduje kolejność meczów.

| Możliwość | Plus | Minus |
|---|---|---|
| Rozegrane zostają, reszta to walkowery 5:0 | nikt nie traci wygranego meczu | kto z nim nie zagrał, dostaje komplet za darmo |
| Anulować wszystkie jego mecze (zawsze albo poniżej połowy) | grupa jest równa | kto wygrał z nim do zera, traci te punkty |
| Rozegrane zostają, walkower za połowę (2,5) | nie ma darmowego kompletu | kto z nim nie zagrał, nie zdobędzie już 30 pkt |
| Walkower wart średnią rywala z jego pozostałych meczów | można dobić do 30 pkt, słabszy nie dostaje kompletu | trudniej wytłumaczyć przy stole |
| Rozegrane zostają, nierozegrane znikają, a rywal dzieli swoją pulę na mecze, które zagrał (np. 2 po 7,5 zamiast 3 po 5) | nikt nic nie traci, nie ma darmowych punktów, można dobić do 30 pkt | u tych graczy jeden słabszy mecz waży więcej |

Pomysł: kara rankingowa dla osoby, która wychodzi w trakcie, skoro wobec pozostałych graczy żadne rozwiązanie nie jest w 100% uczciwe. Nic nie jest zdecydowane. Do przemyślenia:
- jak duża kara i czy w rankingu odmiany, wspólnym, czy w obu
- czy taka sama przy nagłym wypadku (np. pilny telefon)
- żeby nie opłacało się bardziej nie przyjść wcale, niż przyjść i ryzykować karę

W drabince sprawa jest prosta: rywal wygrywa walkowerem, jak do zera.

W kodzie jest gotowa pierwsza wersja (`withdraw` w `src/logic.ts`), a jej przycisk jest wyłączony.

## Shot clock i granie na czas

Do tej pory nie używaliśmy shot clocka. W aplikacji jest, ale domyślnie wyłączony.

Ryzyko: gdy zbliża się koniec limitu w grupie, prowadzący albo słabszy gracz przy remisie może specjalnie przedłużać.
Kłopot z shot clockiem: potrzebna jest osoba, która go obsługuje, i nie wiadomo, jak zrobić to uczciwie.

Pomysły do rozważenia:
- shot clock tylko na ostatnie minuty meczu, na prośbę gracza; obsługuje ktoś, kto akurat nie gra
- bez obsługi, jak zegar szachowy: każdy po swoim uderzeniu sam dotyka telefonu przy stole
- ile sekund, i czy po rozbiciu dłużej

## Masters

Finał sezonu dla pierwszej ósemki rankingu wspólnego. Ranking pokazuje już linię awansu. Do ustalenia:
- układ turnieju, odmiana i dystans
- czy za nieobecnego wchodzi 9. miejsce
- co przy równych punktach na miejscach 8–9 i przy pucharach (teraz: wygrane turnieje, potem podia)

## Pomysł: aplikacja u każdego gracza

- Każdy ma aplikację na swoim telefonie i własny login.
- Konto zawodnika: podgląd swoich wyników, statystyk i miejsca w rankingach.
- Zapisy na turniej przez aplikację, z wyborem tury: 18:00 albo 19:00.
- Wymaga wspólnej bazy. Trzeba będzie zdecydować, jak konta mają się do kodu klubu przy wpisywaniu wyników.

## Pytania bez odpowiedzi

- Nierówne grupy, np. przy 15 osobach: teraz w czwórce mecz jest za 5, a w trójce za 7,5. Czy tak ma być?

## Na końcu

- Wspólna baza w Supabase (osobny projekt), żeby wpisywać wyniki z telefonu przy każdym stole. Oglądać może każdy, wpisywanie po podaniu kodu klubu.
- GitHub: nowe repozytorium `bilard` i publikacja strony.
