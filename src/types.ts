export type Id = string
export type Game = '8-ball' | '9-ball' | '10-ball'
export const GAMES: Game[] = ['8-ball', '9-ball', '10-ball']
/** Do ilu wygranych zwykle gramy. */
export const RACE: Record<Game, number> = { '8-ball': 3, '9-ball': 4, '10-ball': 3 }
/** Grupy 3-osobowe grają dłuższe mecze, żeby każdy spędził przy stole podobny czas. */
export const SMALL: Record<Game, { raceSmall: number; limitSmall: number }> = {
  '8-ball': { raceSmall: 5, limitSmall: 80 }, '9-ball': { raceSmall: 6, limitSmall: 70 }, '10-ball': { raceSmall: 5, limitSmall: 80 },
}
/** Bonus za sposób wygrania partii; najwyżej jeden na partię. */
export type Bonus = 'kij' | 'golden' | 'faule'
export const BONUSES: Record<Game, { kind: Bonus; label: string; pts: number }[]> = {
  '8-ball': [{ kind: 'kij', label: 'Z kija', pts: 2 }],
  '9-ball': [{ kind: 'golden', label: 'Golden break', pts: 1 }, { kind: 'faule', label: 'Na 3 faule', pts: 1 }],
  '10-ball': [{ kind: 'kij', label: 'Z kija', pts: 2 }, { kind: 'faule', label: 'Na faule', pts: 1 }],
}
export const PHOENIX = 3
export type Side = 0 | 1

export interface Player { id: Id; name: string; archived?: boolean }
export interface Season { id: Id; name: string; createdAt: number; past?: PastRow[] }
/** Sumy gracza w jednej odmianie z sezonu sprzed aplikacji. */
export interface PastRow {
  id: Id; game: Game; points: number; won: number; drawn: number; lost: number; ff: number; fa: number
  kij: number; phoenix: number; golden: number; faule: number; cups: number; finals: number; titles: number
}

/** grupy + drabinka, sama drabinka, same grupy */
export type Format = 'groups+ko' | 'ko' | 'groups'

export interface Tournament {
  id: Id
  seasonId: Id
  name: string
  date: string // RRRR-MM-DD
  createdAt: number
  game: Game
  format: Format
  raceGroup: number
  raceKo: number
  limitMin: number // limit meczu w grupie, 0 = bez limitu; drabinka zawsze bez
  raceSmall?: number // to samo w grupach do 3 osób; brak = jak w pozostałych
  limitSmall?: number
  second?: Id[] // zapisani na drugą turę (19:00)
  late?: Id[] // są w grupach, ale jeszcze nie przyszli
  withdrawn?: Id[] // zrezygnowali w trakcie
  shootouts?: Id[][] // rozegrane shoot-outy: kolejność graczy, od najlepszego
  tables: number
  advance: number // ilu wychodzi z grupy
  thirdPlace: boolean // tylko w starszych zapisach; dziś zawsze false
  groups: Id[][] // przy samej drabince: jedna lista w kolejności rozstawienia
}

/** Remis jest możliwy tylko po czasie, a drabinka nie ma limitu czasu. */
export type Result = Side | 'draw'
export type Stage = 'group' | 'ko' | 'third' | 'friendly'

export interface ShotClock {
  on: boolean
  sec: number
  ext: number
  endsAt: number | null // działa do tej chwili
  leftMs: number // ile zostało, gdy stoi
  extUsed: [boolean, boolean] // przedłużenia w bieżącej partii
}

export interface Match {
  id: Id
  tournamentId: Id | null
  seasonId: Id
  game: Game
  stage: Stage
  group: number // numer grupy (stage = group)
  round: number // kolejka w grupie albo runda drabinki, od 0
  slot: number // pozycja w rundzie
  order: number // kolejność grania
  players: [Id | null, Id | null]
  score: [number, number]
  raceTo: number
  value?: number // za ile punktów jest mecz; brak = 5 (drabinka)
  limitMin: number
  table: number | null
  frames: { w: Side; at: number; bonus?: Bonus }[] // at: ms czasu gry
  /** Bonusy dopisane ręcznie, gdy nie ma przebiegu partii (wynik wpisany od razu). */
  extra?: Partial<Record<Bonus, [number, number]>>
  extraPhoenix?: boolean
  breaker: Side // kto rozbija pierwszą partię
  accMs: number // naliczony czas do ostatniej pauzy
  runningSince: number | null
  startedAt: number | null
  endedAt: number | null
  winner: Result | null // null = mecz nieskończony
  walkover?: boolean
  bye?: boolean // wolny los
  quit?: Match // walkower po rezygnacji: mecz sprzed niej, do cofnięcia
  shot: ShotClock
}

export interface Settings {
  shotSec: number
  extSec: number
  breakRule: 'alternate' | 'winner'
  sound: boolean
}

export interface Data {
  v: 1
  players: Record<Id, Player>
  seasons: Record<Id, Season>
  tournaments: Record<Id, Tournament>
  matches: Record<Id, Match>
  settings: Settings
  activeSeason: Id
}
