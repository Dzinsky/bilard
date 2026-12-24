import { useState } from 'react'
import { canPickGroups, currentTournament, drawGroups, groupCount, groupLetter, groupMatches, groupValue, KO_VALUE, MAX_PLAYERS, MIN_PLAYERS, newMatch, uid } from '../logic'
import { addMatches, addPlayer, saveTournament, useData } from '../store'
import { GAMES, RACE, type Game, type Id, type Tournament } from '../types'
import { go, Header, nameOf, num, plural, Stepper, Tabs } from '../ui'

export function PlayerPicker({ value, onChange, max }: { value: Id[]; onChange: (v: Id[]) => void; max: number }) {
  const d = useData()
  const [name, setName] = useState('')
  const players = Object.values(d.players).filter((p) => !p.archived || value.includes(p.id)).sort((a, b) => a.name.localeCompare(b.name, 'pl'))
  // Przy dwóch graczach kolejny zastępuje poprzedniego, w turnieju lista się zamyka.
  const full = max > 2 && value.length >= max
  const toggle = (id: Id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id].slice(-max))
  return (
    <>
      <div className="chips">
        {players.map((p) => <button key={p.id} type="button" aria-pressed={value.includes(p.id)} disabled={full && !value.includes(p.id)} onClick={() => toggle(p.id)}>{p.name}</button>)}
      </div>
      <form className="add" onSubmit={(e) => {
        e.preventDefault()
        if (full) return
        const id = addPlayer(name)
        if (id) { if (!value.includes(id)) onChange([...value, id].slice(-max)); setName('') }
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
  const [name, setName] = useState(`Turniej ${Object.values(d.tournaments).filter((t) => t.seasonId === d.activeSeason).length + 1}`)
  const [date, setDate] = useState(today)
  const [o, setO] = useState({
    game: '8-ball' as Game, raceGroup: RACE['8-ball'], raceKo: RACE['8-ball'],
    limitMin: last?.limitMin ?? 45, tables: 4, thirdPlace: last?.thirdPlace ?? true,
  })
  const [wanted, setWanted] = useState<'2' | '4' | null>(null) // wybór liczby grup, gdy jest możliwy
  const [groups, setGroups] = useState<Id[][] | null>(null)
  const [picked, setPicked] = useState<Id | null>(null)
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
  const koGames = gc * ADVANCE - 1 + Number(o.thirdPlace)

  const draw = () => { setPicked(null); setGroups(drawGroups(ids, gc)); scrollTo(0, 0) }
  const swap = (id: Id) => {
    if (!picked) return setPicked(id)
    setGroups(groups!.map((g) => g.map((x) => (x === picked ? id : x === id ? picked : x))))
    setPicked(null)
  }
  const create = () => {
    const t: Tournament = {
      ...o, format: 'groups+ko', advance: ADVANCE, id: uid(), seasonId: d.activeSeason,
      name: name.trim() || 'Turniej', date: date || today(), createdAt: Date.now(), groups: groups!,
    }
    location.replace('#/')
    saveTournament(t, groupMatches(t, d.settings))
  }

  if (groups) return (
    <>
      <Header title="Losowanie" />
      <main>
        <p>Żeby zamienić dwie osoby miejscami, dotknij jednej, a potem drugiej.</p>
        <div className="groups">
          {groups.map((g, i) => (
            <section key={i} className="group">
              <h2>Grupa {groupLetter(i)}</h2>
              {g.map((id, j) => <button key={id} type="button" aria-pressed={picked === id} onClick={() => swap(id)}><small>{j + 1}</small>{nameOf(d, id)}</button>)}
            </section>
          ))}
        </div>
        <div className="row"><button type="button" onClick={() => setGroups(null)}>Zmień ustawienia</button><button type="button" onClick={draw}>Losuj ponownie</button></div>
        <button type="button" className="primary wide big" onClick={create}>Rozpocznij turniej</button>
      </main>
    </>
  )

  return (
    <>
      <Header title="Nowy turniej" back="" />
      <main>
        <Tabs label="Odmiana" value={o.game} options={GAMES.map((g) => [g, g])} onChange={(game) => set({ game, raceGroup: RACE[game], raceKo: RACE[game] })} />
        <section>
          <h2>Gracze <span className="count">{n} z {MAX_PLAYERS}</span></h2>
          {n === 0 && lastIds.length > 0 && <button type="button" className="wide again" onClick={() => setIds(lastIds)}>Zaznacz graczy z ostatniego turnieju</button>}
          <PlayerPicker value={ids} onChange={setIds} max={MAX_PLAYERS} />
        </section>
        {ok && canPickGroups(n) && (
          <section>
            <h2>Grupy</h2>
            <Tabs label="Liczba grup" value={gc === 4 ? '4' : '2'} options={[['4', `4 grupy po ${per(4)}`], ['2', `2 grupy po ${per(2)}`]]} onChange={setWanted} />
          </section>
        )}
        <section>
          <h2>Zasady</h2>
          <Stepper label="Grupy: do ilu wygranych" value={o.raceGroup} min={1} max={25} onChange={(v) => set({ raceGroup: v })} />
          <Stepper label="Drabinka: do ilu wygranych" value={o.raceKo} min={1} max={25} onChange={(v) => set({ raceKo: v })} />
          <Stepper label="Grupy: limit czasu" value={o.limitMin} min={0} max={180} step={5} format={(v) => (v ? `${v} min` : 'brak')} onChange={(v) => set({ limitMin: v })} />
          <Stepper label="Liczba stołów" value={o.tables} min={1} max={20} onChange={(v) => set({ tables: v })} />
          <label className="check"><input type="checkbox" checked={o.thirdPlace} onChange={(e) => set({ thirdPlace: e.target.checked })} />Mecz o 3. miejsce</label>
        </section>
        <section>
          <h2>Nazwa i data</h2>
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Nazwa turnieju" maxLength={60} />
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Data turnieju" />
        </section>
        <p className="tip left">{ok
          ? `${gc} grupy po ${per(gc)}, z każdej wychodzą ${ADVANCE} osoby, na krzyż do ${gc === 4 ? 'ćwierćfinałów' : 'półfinałów'}. Razem ${plural(games + koGames, 'mecz', 'mecze', 'meczów')}: ${games} w grupach (za ${values} pkt) i ${koGames} w drabince (za ${KO_VALUE} pkt).`
          : `Wybierz od ${MIN_PLAYERS} do ${MAX_PLAYERS} graczy.`}</p>
        <button type="button" className="primary wide big" disabled={!ok} onClick={draw}>Losuj grupy</button>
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
