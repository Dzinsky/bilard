import { useState } from 'react'
import { canPickGroups, currentTournament, groupCount, groupMatches, groupValue, KO_VALUE, MAX_PLAYERS, MIN_PLAYERS, newMatch, uid } from '../logic'
import { addMatches, addPlayer, saveTournament, useData } from '../store'
import { GAMES, RACE, SMALL, type Game, type Id, type Tournament } from '../types'
import { Draw } from './Losowanie'
import { go, Header, num, plural, Stepper, Tabs } from '../ui'

/** second/onSecond: podział na tury; dotknięcie dodaje gracza do tury wybranej nad listą. */
export function PlayerPicker({ value, onChange, max, hide = [], second, onSecond }: {
  value: Id[]; onChange: (v: Id[]) => void; max: number; hide?: Id[]; second?: Id[]; onSecond?: (v: Id[]) => void
}) {
  const d = useData()
  const [name, setName] = useState('')
  const [wave, setWave] = useState<'18' | '19'>('18')
  const players = Object.values(d.players).filter((p) => !hide.includes(p.id) && (!p.archived || value.includes(p.id))).sort((a, b) => a.name.localeCompare(b.name, 'pl'))
  // Przy dwóch graczach kolejny zastępuje poprzedniego, w turnieju lista się zamyka.
  const swap = max === 2 && !onSecond && !hide.length, full = !swap && value.length >= max
  const late = (id: Id) => !!second?.includes(id)
  const add = (id: Id) => {
    if (!value.includes(id)) onChange(swap ? [...value, id].slice(-max) : [...value, id])
    onSecond?.([...second!.filter((x) => x !== id), ...(wave === '19' ? [id] : [])])
  }
  const toggle = (id: Id) => {
    if (value.includes(id) && (!onSecond || late(id) === (wave === '19'))) onChange(value.filter((x) => x !== id))
    else add(id)
  }
  const count = (w: boolean) => value.filter((id) => late(id) === w).length
  return (
    <>
      {onSecond && <Tabs label="Tura, do której dodajesz" value={wave} options={[['18', `Na 18:00 (${count(false)})`], ['19', `Na 19:00 (${count(true)})`]]} onChange={setWave} />}
      <div className="chips">
        {players.map((p) => (
          <button key={p.id} type="button" className={value.includes(p.id) && late(p.id) ? 'late' : ''} aria-pressed={value.includes(p.id)} disabled={full && !value.includes(p.id)} onClick={() => toggle(p.id)}>
            {p.name}{onSecond && value.includes(p.id) && <small>{late(p.id) ? '19' : '18'}</small>}
          </button>
        ))}
      </div>
      <form className="add" onSubmit={(e) => {
        e.preventDefault()
        if (full) return
        const id = addPlayer(name)
        if (id) { if (!hide.includes(id)) add(id); setName('') }
      }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nowy gracz" aria-label="Imię nowego gracza" maxLength={30} enterKeyHint="done" />
        <button type="submit" disabled={full || !name.trim()}>Dodaj</button>
      </form>
    </>
  )
}

const ADVANCE = 2 // ilu wychodzi z grupy
const today = () => new Date().toLocaleDateString('sv')

export default function Nowy() {
  const d = useData()
  const last = Object.values(d.tournaments).sort((a, b) => b.createdAt - a.createdAt)[0] as Tournament | undefined
  const lastIds = last ? last.groups.flat().filter((id) => d.players[id] && !d.players[id].archived).slice(0, MAX_PLAYERS) : []
  const [ids, setIds] = useState<Id[]>([])
  const [second, setSecond] = useState<Id[]>([]) // zapisani na 19:00
  const [name, setName] = useState(`Turniej ${Object.values(d.tournaments).filter((t) => t.seasonId === d.activeSeason).length + 1}`)
  const [date, setDate] = useState(today)
  const [o, setO] = useState({
    game: '8-ball' as Game, raceGroup: RACE['8-ball'], raceKo: RACE['8-ball'],
    limitMin: last?.limitMin ?? 45, tables: 4, ...SMALL['8-ball'],
  })
  const [wanted, setWanted] = useState<'2' | '4' | null>(null) // wybór liczby grup, gdy jest możliwy
  const [drawing, setDrawing] = useState(false)
  const set = (x: Partial<typeof o>) => setO({ ...o, ...x })
  const current = currentTournament(d)

  if (current) return (
    <>
      <Header title="Nowy turniej" back="" />
      <main><p>Trwa {current.name}. Nowy turniej zaczniesz, gdy ten się skończy.</p><a className="btn primary" href="#/">Wróć do turnieju</a></main>
    </>
  )

  const n = ids.length, gc = canPickGroups(n) && wanted ? Number(wanted) : groupCount(n), ok = n >= MIN_PLAYERS && n <= MAX_PLAYERS
  const sizes = (k: number) => Array.from({ length: k }, (_, i) => Math.ceil((n - i) / k))
  const per = (k: number) => [...new Set(sizes(k))].reverse().join('–')
  const values = [...new Set(sizes(gc))].map((x) => num(groupValue(x, gc, ADVANCE))).join(' lub ')
  const games = sizes(gc).reduce((a, x) => a + (x * (x - 1)) / 2, 0)
  const koGames = gc * ADVANCE - 1

  const late = ids.filter((id) => second.includes(id)), early = ids.filter((id) => !second.includes(id))
  const waves = late.length > 0 && early.length > 0 // sama druga tura = zwykły turniej

  /** Jakie grupy wyjdą: małe (3 osoby) czy większe. Zanim są gracze, pokazujemy zasady dla większych. */
  const has = (small: boolean) => (ok ? sizes(gc).some((x) => (x <= 3) === small) : !small)
  const big = has(true) ? `Grupy ${sizes(gc)[0]}-osobowe` : 'Grupy'
  const limit = (v: number) => (v ? `${v} min` : 'brak')

  const create = (groups: Id[][]) => {
    const t: Tournament = {
      ...o, thirdPlace: false, format: 'groups+ko', advance: ADVANCE, id: uid(), seasonId: d.activeSeason,
      name: name.trim() || 'Turniej', date: date || today(), createdAt: Date.now(), groups,
      ...(waves ? { second: late, late } : {}),
    }
    location.replace('#/')
    saveTournament(t, groupMatches(t, d.settings))
  }

  if (drawing) return (
    <Draw title="Losowanie" fixed={Array.from({ length: gc }, () => [])} ids={ids} late={waves ? late : []}
      action="Rozpocznij turniej" onBack={() => setDrawing(false)} onDone={create} />
  )

  return (
    <>
      <Header title="Nowy turniej" back="" />
      <main>
        <Tabs label="Odmiana" value={o.game} options={GAMES.map((g) => [g, g])} onChange={(game) => set({ game, raceGroup: RACE[game], raceKo: RACE[game], ...SMALL[game] })} />
        <section>
          <h2>Gracze <span className="count">{n} z {MAX_PLAYERS}</span></h2>
          {n === 0 && lastIds.length > 0 && <button type="button" className="wide again" onClick={() => { setIds(lastIds); setSecond(last?.second ?? []) }}>Zaznacz graczy z ostatniego turnieju</button>}
          <PlayerPicker value={ids} onChange={setIds} max={MAX_PLAYERS} second={second} onSecond={setSecond} />
        </section>
        {ok && canPickGroups(n) && (
          <section>
            <h2>Grupy</h2>
            <Tabs label="Liczba grup" value={gc === 4 ? '4' : '2'} options={[['4', `4 grupy po ${per(4)}`], ['2', `2 grupy po ${per(2)}`]]} onChange={setWanted} />
          </section>
        )}
        <section>
          <h2>Zasady</h2>
          {has(false) && <>
            <Stepper label={`${big}: do ilu wygranych`} value={o.raceGroup} min={1} max={25} onChange={(v) => set({ raceGroup: v })} />
            <Stepper label={`${big}: limit czasu`} value={o.limitMin} min={0} max={180} step={5} format={limit} onChange={(v) => set({ limitMin: v })} />
          </>}
          {has(true) && <>
            <Stepper label="Grupy 3-osobowe: do ilu wygranych" value={o.raceSmall} min={1} max={25} onChange={(v) => set({ raceSmall: v })} />
            <Stepper label="Grupy 3-osobowe: limit czasu" value={o.limitSmall} min={0} max={180} step={5} format={limit} onChange={(v) => set({ limitSmall: v })} />
          </>}
          <Stepper label="Drabinka: do ilu wygranych" value={o.raceKo} min={1} max={25} onChange={(v) => set({ raceKo: v })} />
          <Stepper label="Liczba stołów" value={o.tables} min={1} max={20} onChange={(v) => set({ tables: v })} />
        </section>
        <section>
          <h2>Nazwa i data</h2>
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Nazwa turnieju" maxLength={60} />
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Data turnieju" />
        </section>
        <p className="tip left">{ok
          ? `${gc} grupy po ${per(gc)}, z każdej wychodzą ${ADVANCE} osoby, na krzyż do ${gc === 4 ? 'ćwierćfinałów' : 'półfinałów'}. Razem ${plural(games + koGames, 'mecz', 'mecze', 'meczów')}: ${games} w grupach (za ${values} pkt) i ${koGames} w drabince (za ${KO_VALUE} pkt).`
          : `Wybierz od ${MIN_PLAYERS} do ${MAX_PLAYERS} graczy.`}</p>
        {ok && waves && <p className="tip left">Losujesz od razu całe grupy: {early.length} z 18:00 i {late.length} z 19:00. Do 19:00 grają ze sobą tylko ci, którzy już są.</p>}
        <button type="button" className="primary wide big" disabled={!ok} onClick={() => { setDrawing(true); scrollTo(0, 0) }}>Losuj grupy</button>
      </main>
    </>
  )
}

export function Szybki() {
  const d = useData()
  const [ids, setIds] = useState<Id[]>([])
  const [game, setGame] = useState<Game>('8-ball')
  const [raceTo, setRace] = useState(RACE['8-ball'])
  const [limitMin, setLimit] = useState(0)
  return (
    <>
      <Header title="Szybki mecz" back="" />
      <main>
        <section><h2>Dwóch graczy</h2><PlayerPicker value={ids} onChange={setIds} max={2} /></section>
        <section>
          <h2>Gra</h2>
          <Tabs label="Odmiana" value={game} options={GAMES.map((g) => [g, g])} onChange={(g) => { setGame(g); setRace(RACE[g]) }} />
          <Stepper label="Do ilu wygranych" value={raceTo} min={1} max={25} onChange={setRace} />
          <Stepper label="Limit czasu" value={limitMin} min={0} max={180} step={5} format={(v) => (v ? `${v} min` : 'brak')} onChange={setLimit} />
        </section>
        <p className="tip left">Mecz wejdzie do statystyk sezonu, ale nie da punktów do rankingu.</p>
        <button type="button" className="primary wide big" disabled={ids.length !== 2} onClick={() => {
          const m = newMatch({ seasonId: d.activeSeason, game, raceTo, limitMin, stage: 'friendly', players: [ids[0], ids[1]] }, d.settings)
          addMatches([m])
          go(`m/${m.id}`)
        }}>Dalej</button>
      </main>
    </>
  )
}
