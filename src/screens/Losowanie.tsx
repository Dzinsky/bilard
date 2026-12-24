import { useState } from 'react'
import { addWave, canPlace, drawInto, groupLetter, MAX_PLAYERS } from '../logic'
import { getData, saveTournament, tMatches, useData } from '../store'
import type { Id, Tournament } from '../types'
import { Header, nameOf, plural, Tabs } from '../ui'
import { PlayerPicker } from './Nowy'

/** Przydział graczy do grup: losuje aplikacja albo wpisuje się losy wyciągnięte na sali. fixed: kto już jest w grupach. */
export function Draw({ title, fixed, ids, onBack, onDone, action }: {
  title: string; fixed: Id[][]; ids: Id[]; onBack: () => void; onDone: (groups: Id[][]) => void; action: string
}) {
  const d = useData()
  const [how, setHow] = useState<'app' | 'losy'>('app')
  const [groups, setGroups] = useState(() => drawInto(fixed, ids))
  const [picked, setPicked] = useState<Id | null>(null)
  const total = fixed.flat().length + ids.length
  const sizes = groups.map((g) => g.length)
  const at = (id: Id) => groups.findIndex((g) => g.includes(id))
  const left = ids.filter((id) => at(id) < 0).length
  const change = (h: 'app' | 'losy') => { setHow(h); setPicked(null); setGroups(h === 'app' ? drawInto(fixed, ids) : fixed) }
  const swap = (id: Id) => {
    if (!picked) return setPicked(id)
    setGroups(groups.map((g) => g.map((x) => (x === picked ? id : x === id ? picked : x))))
    setPicked(null)
  }
  const place = (id: Id, g: number) =>
    setGroups(groups.map((x, i) => (i === g && !x.includes(id) ? [...x, id] : x.filter((y) => y !== id))))
  return (
    <>
      <Header title={title} />
      <Tabs label="Sposób losowania" value={how} options={[['app', 'Losuje aplikacja'], ['losy', 'Losy na sali']]} onChange={change} />
      <main>
        {how === 'losy' && (
          <section>
            <p className="tip left">Zaznacz przy każdym graczu grupę, którą wyciągnął.</p>
            <ul className="lots">{ids.map((id) => (
              <li key={id}><span>{nameOf(d, id)}</span>
                <div role="group" aria-label={`Grupa: ${nameOf(d, id)}`}>
                  {groups.map((_, g) => (
                    <button key={g} type="button" aria-pressed={at(id) === g}
                      disabled={at(id) !== g && !canPlace(sizes.map((n, i) => (i === at(id) ? n - 1 : n)), g, total)} onClick={() => place(id, g)}>{groupLetter(g)}</button>
                  ))}
                </div>
              </li>
            ))}</ul>
          </section>
        )}
        {how === 'app' && <p>Żeby zamienić dwie osoby miejscami, dotknij jednej, a potem drugiej.</p>}
        <div className="groups">
          {groups.map((g, i) => (
            <section key={i} className="group">
              <h2>Grupa {groupLetter(i)}</h2>
              {g.map((id, j) => (
                <button key={id} type="button" aria-pressed={picked === id} disabled={how === 'losy' || fixed[i].includes(id)} onClick={() => swap(id)}><small>{j + 1}</small>{nameOf(d, id)}</button>
              ))}
            </section>
          ))}
        </div>
        <div className="row">
          <button type="button" onClick={onBack}>Wstecz</button>
          {how === 'app' ? <button type="button" onClick={() => change('app')}>Losuj ponownie</button> : <button type="button" onClick={() => setGroups(fixed)}>Wyczyść</button>}
        </div>
        <button type="button" className="primary wide big" disabled={left > 0} onClick={() => onDone(groups)}>
          {left ? `Bez grupy: ${plural(left, 'osoba', 'osoby', 'osób')}` : action}
        </button>
      </main>
    </>
  )
}

/** Druga tura: gracze, którzy przyszli później, dolosowani do trwających grup. */
export function SecondWave({ t }: { t: Tournament }) {
  const d = useData()
  const [ids, setIds] = useState<Id[]>(t.waiting ?? [])
  const [draw, setDraw] = useState(false)
  const inside = t.groups.flat(), total = inside.length + ids.length
  const short = total < t.groups.length * 2
  if (draw) return (
    <Draw title="Druga tura" fixed={t.groups} ids={ids} action="Dołącz do turnieju" onBack={() => setDraw(false)}
      onDone={(groups) => {
        const now = getData(), x = addWave(now.tournaments[t.id], tMatches(now, t.id), groups, now.settings)
        location.replace('#/')
        saveTournament(x.t, x.ms)
      }} />
  )
  return (
    <>
      <Header title="Druga tura" back="" />
      <main>
        <section>
          <h2>Kto przyszedł? <span className="count">{ids.length}</span></h2>
          <p className="tip left">Odznacz nieobecnych. Możesz też dodać kogoś, kto się nie zapisał.</p>
          <PlayerPicker value={ids} onChange={setIds} max={MAX_PLAYERS - inside.length} hide={inside} />
        </section>
        <p className="tip left">{short ? `Za mało osób na ${t.groups.length} grupy: w każdej muszą być co najmniej 2.` : `Razem w turnieju: ${plural(total, 'gracz', 'gracze', 'graczy')} (${inside.map((id) => nameOf(d, id)).join(', ')} już ${inside.length === 1 ? 'gra' : 'grają'}).`}</p>
        <button type="button" className="primary wide big" disabled={short} onClick={() => setDraw(true)}>{ids.length ? 'Dalej: losowanie' : 'Gramy bez drugiej tury'}</button>
      </main>
    </>
  )
}
