import { useState } from 'react'
import { canDrop, canPlace, drawInto, drawWaves, groupLetter, MAX_PLAYERS, recompose, regroup } from '../logic'
import { getData, replaceTournament, tMatches, useData } from '../store'
import type { Id, Tournament } from '../types'
import { Header, nameOf, plural, Tabs } from '../ui'
import { PlayerPicker } from './Nowy'

/** Przydział graczy do grup: losuje aplikacja albo wpisuje się losy wyciągnięte na sali. fixed: kto już jest w grupach. */
export function Draw({ title, fixed, ids, late = [], onBack, onDone, action }: {
  title: string; fixed: Id[][]; ids: Id[]; late?: Id[]; onBack: () => void; onDone: (groups: Id[][]) => void; action: string
}) {
  const d = useData()
  const deal = () => (fixed.flat().length ? drawInto(fixed, ids) : drawWaves(ids, late, fixed.length))
  const [how, setHow] = useState<'app' | 'losy'>('app')
  const [groups, setGroups] = useState(() => deal())
  const [picked, setPicked] = useState<Id | null>(null)
  const total = fixed.flat().length + ids.length
  const sizes = groups.map((g) => g.length)
  const at = (id: Id) => groups.findIndex((g) => g.includes(id))
  const left = ids.filter((id) => at(id) < 0).length
  const change = (h: 'app' | 'losy') => { setHow(h); setPicked(null); setGroups(h === 'app' ? deal() : fixed) }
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
              <li key={id}><span>{nameOf(d, id)}{late.includes(id) && <small className="at19">19:00</small>}</span>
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
                <button key={id} type="button" aria-pressed={picked === id} disabled={how === 'losy' || fixed[i].includes(id)} onClick={() => swap(id)}><small>{j + 1}</small>{nameOf(d, id)}{late.includes(id) && <small className="at19">19:00</small>}</button>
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

/** Zmiana składu przed drugą turą: ktoś z 19:00 nie przyjdzie albo doszedł ktoś niezapisany. */
export function SecondWave({ t }: { t: Tournament }) {
  const d = useData()
  const ms = tMatches(d, t.id)
  const [start] = useState(() => t.late!.filter((id) => canDrop(t, ms, id)))
  const [ids, setIds] = useState<Id[]>(start)
  const [draw, setDraw] = useState<{ groups: Id[][]; pool: Id[] } | null>(null)
  const inside = t.groups.flat().filter((id) => !start.includes(id))
  const out = start.filter((id) => !ids.includes(id)), add = ids.filter((id) => !start.includes(id))
  if (draw) return (
    <Draw title="Nowy skład" fixed={draw.groups} ids={draw.pool} late={t.late} action="Zapisz skład" onBack={() => setDraw(null)}
      onDone={(groups) => {
        const now = getData(), x = recompose(now.tournaments[t.id], tMatches(now, t.id), groups, now.settings)
        location.replace('#/')
        replaceTournament(x.t, x.ms)
      }} />
  )
  const next = regroup(t, ms, out, add), short = drawInto(next.groups, next.pool).some((g) => g.length < 2)
  return (
    <>
      <Header title="Zmiana składu" back="" />
      <main>
        <section>
          <h2>Kto będzie na 19:00? <span className="count">{ids.length}</span></h2>
          <p className="tip left">Odznacz tych, którzy nie przyjdą. Możesz też dodać kogoś, kto się nie zapisał.</p>
          <PlayerPicker value={ids} onChange={setIds} max={MAX_PLAYERS - inside.length} hide={inside} />
        </section>
        <p className="tip left">{short ? 'Za mało osób: w każdej grupie muszą być co najmniej 2.' : `Razem w turnieju: ${plural(inside.length + ids.length, 'gracz', 'gracze', 'graczy')}. Rozegrane mecze zostają.`}</p>
        <button type="button" className="primary wide big" disabled={short || !out.length && !add.length} onClick={() => setDraw(next)}>Dalej</button>
      </main>
    </>
  )
}
