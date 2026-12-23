import { useState } from 'react'
import { bracketMatches, defaultGroupCount, drawGroups, groupLetter, groupMatches, newMatch, placeInBracket, shuffle, uid } from '../logic'
import { addMatches, addPlayer, saveTournament, useData } from '../store'
import { GAMES, type Format, type Game, type Id, type Tournament } from '../types'
import { go, Header, nameOf, plural, Stepper, Tabs } from '../ui'

export function PlayerPicker({ value, onChange, max = Infinity }: { value: Id[]; onChange: (v: Id[]) => void; max?: number }) {
  const d = useData()
  const [name, setName] = useState('')
  const players = Object.values(d.players).filter((p) => !p.archived || value.includes(p.id)).sort((a, b) => a.name.localeCompare(b.name, 'pl'))
  const toggle = (id: Id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id].slice(-max))
  return (
    <>
      <div className="chips">
        {players.map((p) => <button key={p.id} type="button" aria-pressed={value.includes(p.id)} onClick={() => toggle(p.id)}>{p.name}</button>)}
      </div>
      <form className="add" onSubmit={(e) => {
        e.preventDefault()
        const id = addPlayer(name)
        if (id) { if (!value.includes(id)) onChange([...value, id].slice(-max)); setName('') }
      }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nowy gracz" aria-label="Imię nowego gracza" maxLength={30} enterKeyHint="done" />
        <button type="submit" disabled={!name.trim()}>Dodaj</button>
      </form>
    </>
  )
}

const today = () => new Date().toLocaleDateString('sv')

export default function Nowy() {
  const d = useData()
  const last = Object.values(d.tournaments).sort((a, b) => b.createdAt - a.createdAt)[0] as Tournament | undefined
  const [ids, setIds] = useState<Id[]>([])
  const [name, setName] = useState(`Turniej ${Object.values(d.tournaments).filter((t) => t.seasonId === d.activeSeason).length + 1}`)
  const [date, setDate] = useState(today)
  const [o, setO] = useState({
    game: (last?.game ?? '8-ball') as Game, format: (last?.format ?? 'groups+ko') as Format,
    raceGroup: last?.raceGroup ?? 3, raceKo: last?.raceKo ?? 5, limitMin: last?.limitMin ?? 45,
    tables: last?.tables ?? 2, advance: last?.advance ?? 2, thirdPlace: last?.thirdPlace ?? true,
  })
  const [count, setCount] = useState<number | null>(null)
  const [groups, setGroups] = useState<Id[][] | null>(null)
  const [picked, setPicked] = useState<Id | null>(null)
  const set = (x: Partial<typeof o>) => setO({ ...o, ...x })

  const n = ids.length, maxGroups = Math.max(1, Math.floor(n / 3))
  const gc = o.format === 'ko' ? 1 : Math.min(count ?? defaultGroupCount(n), maxGroups)
  const smallest = Math.floor(n / gc)
  const advance = Math.max(gc === 1 ? 2 : 1, Math.min(o.advance, smallest))
  const need = o.format === 'ko' ? 2 : 3
  const games = o.format === 'ko' ? 0 : Array.from({ length: gc }, (_, i) => Math.ceil((n - i) / gc)).reduce((a, x) => a + (x * (x - 1)) / 2, 0)
  const inKo = o.format === 'ko' ? n : o.format === 'groups' ? 0 : gc * advance
  const koGames = inKo ? inKo - 1 + (o.thirdPlace && inKo >= 4 ? 1 : 0) : 0

  const draw = () => { setPicked(null); setGroups(o.format === 'ko' ? [shuffle(ids)] : drawGroups(ids, gc)); scrollTo(0, 0) }
  const swap = (id: Id) => {
    if (!picked) return setPicked(id)
    setGroups(groups!.map((g) => g.map((x) => (x === picked ? id : x === id ? picked : x))))
    setPicked(null)
  }
  const create = () => {
    const t: Tournament = { ...o, advance, id: uid(), seasonId: d.activeSeason, name: name.trim() || 'Turniej', date: date || today(), createdAt: Date.now(), groups: groups! }
    saveTournament(t)
    addMatches(t.format === 'ko'
      ? bracketMatches(t, placeInBracket(groups![0].map((id) => ({ id, group: -1 }))), d.settings, 0)
      : groupMatches(t, d.settings))
    location.replace(`#/t/${t.id}`)
  }

  if (groups) return (
    <>
      <Header title="Losowanie" />
      <main>
        <p>{o.format === 'ko' ? 'Kolejność rozstawienia w drabince.' : 'Skład grup.'} Żeby zamienić dwie osoby miejscami, dotknij jednej, a potem drugiej.</p>
        <div className="groups">
          {groups.map((g, i) => (
            <section key={i} className="group">
              <h2>{o.format === 'ko' ? 'Rozstawienie' : `Grupa ${groupLetter(i)}`}</h2>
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
        <section>
          <h2>Gracze {n > 0 && <span className="count">{n}</span>}</h2>
          <PlayerPicker value={ids} onChange={setIds} />
        </section>
        <section>
          <h2>Gra</h2>
          <Tabs label="Odmiana" value={o.game} options={GAMES.map((g) => [g, g])} onChange={(game) => set({ game })} />
          <Tabs label="Format" value={o.format} options={[['groups+ko', 'Grupy i drabinka'], ['groups', 'Same grupy'], ['ko', 'Drabinka']]} onChange={(format) => set({ format })} />
          {o.format !== 'ko' && <Stepper label="Liczba grup" value={gc} min={1} max={maxGroups} onChange={setCount} />}
          {o.format === 'groups+ko' && <Stepper label="Awans z grupy" value={advance} min={gc === 1 ? 2 : 1} max={Math.max(2, smallest)} onChange={(v) => set({ advance: v })} />}
          {o.format !== 'ko' && <Stepper label="Grupy: do ilu wygranych" value={o.raceGroup} min={1} max={25} onChange={(v) => set({ raceGroup: v })} />}
          {o.format !== 'groups' && <Stepper label="Drabinka: do ilu wygranych" value={o.raceKo} min={1} max={25} onChange={(v) => set({ raceKo: v })} />}
          <Stepper label="Limit czasu meczu" value={o.limitMin} min={0} max={180} step={5} format={(v) => (v ? `${v} min` : 'brak')} onChange={(v) => set({ limitMin: v })} />
          <Stepper label="Liczba stołów" value={o.tables} min={1} max={20} onChange={(v) => set({ tables: v })} />
          {o.format !== 'groups' && <label className="check"><input type="checkbox" checked={o.thirdPlace} onChange={(e) => set({ thirdPlace: e.target.checked })} />Mecz o 3. miejsce</label>}
        </section>
        <section>
          <h2>Nazwa i data</h2>
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Nazwa turnieju" maxLength={60} />
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Data turnieju" />
        </section>
        <p className="tip left">{n < need ? `Wybierz co najmniej ${need} graczy.` : `Razem ${plural(games + koGames, 'mecz', 'mecze', 'meczów')}${games && koGames ? `: ${games} w grupach i ${koGames} w drabince` : ''}.`}</p>
        <button type="button" className="primary wide big" disabled={n < need} onClick={draw}>{o.format === 'ko' ? 'Losuj drabinkę' : 'Losuj grupy'}</button>
      </main>
    </>
  )
}

export function Szybki() {
  const d = useData()
  const [ids, setIds] = useState<Id[]>([])
  const [game, setGame] = useState<Game>('8-ball')
  const [raceTo, setRace] = useState(5)
  const [limitMin, setLimit] = useState(0)
  return (
    <>
      <Header title="Szybki mecz" back="" />
      <main>
        <section><h2>Dwóch graczy</h2><PlayerPicker value={ids} onChange={setIds} max={2} /></section>
        <section>
          <h2>Gra</h2>
          <Tabs label="Odmiana" value={game} options={GAMES.map((g) => [g, g])} onChange={setGame} />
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
