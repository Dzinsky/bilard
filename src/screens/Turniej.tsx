import { useState } from 'react'
import { bracketMatches, freeTable, groupLetter, isLive, placeInBracket, placements, pointsFor, qualifiers, queue, roundName, standings, status } from '../logic'
import { addMatches, removeMatches, removeTournament, tMatches, useData } from '../store'
import type { Id, Match, Tournament } from '../types'
import { ConfirmButton, dateLabel, go, Header, MatchRow, nameOf, signed, Tabs } from '../ui'

type Tab = 'mecze' | 'grupy' | 'drabinka' | 'wyniki'

export default function Turniej({ id, home = false }: { id: Id; home?: boolean }) {
  const d = useData()
  const t = d.tournaments[id]
  const [tab, setTab] = useState<Tab | null>(null)
  if (!t) return <><Header title="Nie ma takiego turnieju" back="" /><main><p>Mógł zostać usunięty.</p></main></>
  const ms = tMatches(d, id), st = status(t, ms)
  const tabs: [Tab, string][] = [['mecze', 'Mecze']]
  if (t.format !== 'ko') tabs.push(['grupy', 'Grupy'])
  if (t.format !== 'groups') tabs.push(['drabinka', 'Drabinka'])
  if (st === 'done') tabs.unshift(['wyniki', 'Wyniki'])
  const cur = tabs.some(([k]) => k === tab) ? tab! : st === 'done' ? 'wyniki' : 'mecze'
  const drawKo = () => {
    addMatches(bracketMatches(t, placeInBracket(qualifiers(t, ms)), d.settings, ms.length))
    setTab('drabinka')
  }
  return (
    <>
      <Header title={t.name} back={home ? undefined : st === 'done' ? 'sezon' : ''}><span className="meta">{t.game}</span></Header>
      <Tabs label="Widok turnieju" value={cur} options={tabs} onChange={setTab} />
      <main>
        {home && <LiveFriendlies />}
        {st === 'draw' && (
          <section className="verdict">
            <h2>Grupy rozegrane</h2>
            <p>Sprawdź tabele. Po ułożeniu drabinki wyniki grup są zamknięte.</p>
            <button type="button" className="primary wide" onClick={drawKo}>Ułóż drabinkę</button>
          </section>
        )}
        {cur === 'mecze' && <Queue t={t} ms={ms} />}
        {cur === 'grupy' && <Groups t={t} ms={ms} />}
        {cur === 'drabinka' && <Bracket t={t} ms={ms} />}
        {cur === 'wyniki' && <Results t={t} ms={ms} />}
      </main>
    </>
  )
}

export function LiveFriendlies() {
  const d = useData()
  const live = Object.values(d.matches).filter((m) => m.stage === 'friendly' && isLive(m))
  return live.length > 0 && <section><h2>Poza turniejem</h2>{live.map((m) => <MatchRow key={m.id} d={d} m={m} all={[m]} />)}</section>
}

function Queue({ t, ms }: { t: Tournament; ms: Match[] }) {
  const d = useData()
  const live = ms.filter(isLive), q = queue(ms)
  const done = ms.filter((m) => m.winner !== null && !m.bye).sort((a, b) => b.endedAt! - a.endedAt!)
  const free = Math.max(0, t.tables - live.length)
  const now = q.filter((x) => x.ready), later = q.filter((x) => !x.ready && x.m.players.every(Boolean))
  // Na wolne stoły tylko mecze, w których nikt się nie powtarza.
  const next: Match[] = [], used = new Set<Id>()
  for (const { m } of now) {
    if (next.length >= free) break
    if (m.players.some((p) => used.has(p!))) continue
    m.players.forEach((p) => used.add(p!))
    next.push(m)
  }
  const wait = [...now.map((x) => x.m).filter((m) => !next.includes(m)), ...later.map((x) => x.m)].sort((a, b) => a.order - b.order)
  return (
    <>
      {live.length > 0 && <section><h2>Teraz grają</h2>{live.map((m) => <MatchRow key={m.id} d={d} m={m} all={ms} />)}</section>}
      {next.length > 0 && <section><h2>Do stołu</h2>{next.map((m, i) => <MatchRow key={m.id} d={d} m={m} all={ms} note={i === 0 && freeTable(t, ms) ? `wolny stół ${freeTable(t, ms)}` : undefined} />)}</section>}
      {wait.length > 0 && <section><h2>W kolejce</h2>{wait.map((m) => <MatchRow key={m.id} d={d} m={m} all={ms} dim />)}</section>}
      {done.length > 0 && <section><h2>Rozegrane</h2>{done.map((m) => <MatchRow key={m.id} d={d} m={m} all={ms} />)}</section>}
      <p className="tip left">{dateLabel(t.date)}{t.limitMin ? `, limit ${t.limitMin} min na mecz` : ''}</p>
      <a className="btn" href="#/szybki">Szybki mecz poza turniejem</a>
      <ConfirmButton label="Usuń turniej" question={`„${t.name}” i wszystkie jego mecze znikną, także z rankingu i statystyk. Tego nie da się cofnąć.`} action="Usuń turniej"
        onConfirm={() => { go(''); removeTournament(t.id) }} />
    </>
  )
}

function Groups({ t, ms }: { t: Tournament; ms: Match[] }) {
  const d = useData()
  return t.groups.map((g, i) => {
    const gm = ms.filter((m) => m.stage === 'group' && m.group === i)
    return (
      <section key={i}>
        <h2>Grupa {groupLetter(i)}</h2>
        <table>
          <thead><tr><th>Gracz</th><th><abbr title="Rozegrane mecze">M</abbr></th><th><abbr title="Wygrane i przegrane">W–P</abbr></th><th>Partie</th><th><abbr title="Bilans partii">+/−</abbr></th></tr></thead>
          <tbody>
            {standings(g, gm).map((r, p) => (
              <tr key={r.id} className={t.format === 'groups+ko' && p < t.advance ? 'in' : ''}>
                <td><i>{p + 1}</i>{nameOf(d, r.id)}</td><td>{r.played}</td><td>{r.won}–{r.lost}</td><td>{r.ff}:{r.fa}</td><td>{signed(r.ff - r.fa)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {gm.map((m) => <MatchRow key={m.id} d={d} m={m} all={ms} showStage={false} dim={m.winner === null && !isLive(m)} />)}
      </section>
    )
  })
}

function Bracket({ t, ms }: { t: Tournament; ms: Match[] }) {
  const d = useData()
  const ko = ms.filter((m) => m.stage === 'ko'), third = ms.find((m) => m.stage === 'third')
  if (!ko.length) return <p>Drabinka powstanie, gdy skończą się mecze w grupach. Awansuje po {t.advance} z każdej grupy.</p>
  const rounds = Math.max(...ko.map((m) => m.round)) + 1
  const started = [...ko, ...(third ? [third] : [])].some((m) => m.startedAt !== null)
  const cell = (m: Match) => (
    <a className={`tie ${isLive(m) ? 'live' : ''}`} href={m.bye ? undefined : `#/m/${m.id}`} key={m.id}>
      {[0, 1].map((s) => (
        <span key={s} className={m.winner === s ? 'win' : m.winner !== null ? 'out' : ''}>
          {m.bye && !m.players[s] ? 'wolny los' : nameOf(d, m.players[s])}<b>{!m.bye && (m.winner !== null || isLive(m)) ? m.score[s] : ''}</b>
        </span>
      ))}
    </a>
  )
  return (
    <>
      <div className="bracket" tabIndex={0} aria-label="Drabinka, przewijaj w bok">
        {Array.from({ length: rounds }, (_, r) => (
          <div key={r} className="round"><h3>{roundName(r, rounds)}</h3><div className="ties">{ko.filter((m) => m.round === r).map((m) => <div className="slot" key={m.id}>{cell(m)}</div>)}</div></div>
        ))}
      </div>
      {third && <section className="third"><h2>O 3. miejsce</h2>{cell(third)}</section>}
      {t.format === 'groups+ko' && !started && (
        <ConfirmButton className="" label="Cofnij drabinkę" question="Drabinka zniknie, a wyniki grup znów będzie można poprawić." action="Cofnij drabinkę"
          onConfirm={() => removeMatches((m) => m.tournamentId !== t.id || m.stage === 'group')} />
      )}
    </>
  )
}

function Results({ t, ms }: { t: Tournament; ms: Match[] }) {
  const d = useData()
  const p = placements(t, ms)
  return (
    <section>
      <p className="champion"><span>Zwycięstwo</span><strong>{p.filter((x) => x.place === 1).map((x) => nameOf(d, x.id)).join(', ')}</strong></p>
      <table>
        <thead><tr><th>Miejsce i gracz</th><th>Punkty do rankingu</th></tr></thead>
        <tbody>{p.map((x) => <tr key={x.id}><td><i>{x.place}</i><a href={`#/gracz/${x.id}`}>{nameOf(d, x.id)}</a></td><td>{pointsFor(x.place, d.settings.points)}</td></tr>)}</tbody>
      </table>
    </section>
  )
}
