import { useState } from 'react'
import { playerStats, ranking, type Stat } from '../logic'
import { tMatches, useData } from '../store'
import { GAMES, type Game, type Id, type Match } from '../types'
import { dateLabel, Header, MatchRow, minutes, nameOf, num, pct, points, signed, Tabs } from '../ui'
import { Card } from './Start'

const PODIUM = 3 // puchary w każdej odmianie
const MASTERS = 8 // awans do finału sezonu z rankingu wspólnego
/** Skuteczność liczona z partii, nie z meczów. */
const rate = (s: Stat) => s.ff / (s.ff + s.fa || 1)
const finished = (ms: Match[]) => ms.filter((m) => m.winner !== null && !m.bye).sort((a, b) => b.endedAt! - a.endedAt!)

export default function Sezon() {
  const d = useData()
  const [tab, setTab] = useState<'ranking' | 'turnieje' | 'mecze' | 'statystyki'>('ranking')
  const [sid, setSid] = useState(d.activeSeason)
  const [sort, setSort] = useState<'won' | 'pct' | 'frames'>('pct')
  const [game, setGame] = useState<Game | ''>('')
  const [who, setWho] = useState('')
  const seasons = Object.values(d.seasons).sort((a, b) => b.createdAt - a.createdAt)
  const ms = finished(Object.values(d.matches).filter((m) => m.seasonId === sid))
  const past = d.seasons[sid]?.past // sezon sprzed aplikacji: same sumy
  const rank = ranking(d, sid, game || undefined)
  const ts = Object.values(d.tournaments).filter((t) => t.seasonId === sid).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
  const sms = game ? ms.filter((m) => m.game === game) : ms // statystyki wybranej odmiany
  const stats = [...playerStats(sms, past?.filter((p) => !game || p.game === game)).values()].sort((a, b) =>
    (sort === 'won' ? 0 : sort === 'pct' ? rate(b) - rate(a) : b.ff - b.fa - (a.ff - a.fa)) || b.won - a.won)
  const sum = (s: Stat) => s.kij + s.golden + s.faule + s.phoenix
  const bonus = stats.filter(sum).sort((a, b) => sum(b) - sum(a))
  const real = sms.filter((m) => !m.walkover), timed = real.filter((m) => m.accMs > 60_000)
  const frames = real.reduce((a, m) => a + m.score[0] + m.score[1], 0)
  const time = timed.reduce((a, m) => a + m.accMs, 0), timedFrames = timed.reduce((a, m) => a + m.score[0] + m.score[1], 0)
  const shown = who ? ms.filter((m) => m.players.includes(who)) : ms
  return (
    <>
      <Header title="Sezon">
        {seasons.length > 1
          ? <select value={sid} onChange={(e) => setSid(e.target.value)} aria-label="Wybierz sezon">{seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          : <span className="meta">{seasons[0].name}</span>}
      </Header>
      <Tabs label="Widok sezonu" value={tab} options={[['ranking', 'Ranking'], ['turnieje', 'Turnieje'], ['mecze', 'Mecze'], ['statystyki', 'Statystyki']]} onChange={setTab} />
      <main>
        {(tab === 'ranking' || tab === 'statystyki') && <Tabs label="Odmiana" value={game} options={[['', 'Wspólny'], ...GAMES.map((g): [Game, string] => [g, g])]} onChange={setGame} />}
        {tab === 'ranking' && (rank.length ? (
          <>
          <p className="tip left">{game ? `Na koniec sezonu puchary za miejsca 1–${PODIUM}.` : `Pierwsza ósemka gra na koniec sezonu w Masters.`}</p>
          <table className={`rank ${game ? '' : 'masters'}`}>
            <thead><tr><th>Gracz</th>{!past && <th><abbr title="Rozegrane turnieje">T</abbr></th>}<th><abbr title="Puchar: wyjścia z grupy">Puch.</abbr></th><th><abbr title="Udział w finale">Finał</abbr></th><th><abbr title="Wygrane turnieje">Wygr.</abbr></th><th className="wide-only">Bonus</th><th>Punkty</th></tr></thead>
            <tbody>{rank.map((r, i) => (
              <tr key={r.id} className={i < (game ? PODIUM : MASTERS) ? 'in' : ''}><td><i>{i + 1}</i><a href={`#/gracz/${r.id}`}>{nameOf(d, r.id)}</a></td>{!past && <td>{r.tournaments}</td>}<td>{r.cups}</td><td>{r.finals}</td><td>{r.titles}</td><td className="wide-only">{r.bonus || '–'}</td><td><b>{past ? num(r.points) : points(r.points)}</b></td></tr>
            ))}</tbody>
          </table>
          </>
        ) : <p>{game ? `W tym sezonie nie było jeszcze turnieju w ${game}.` : 'Ranking pojawi się po pierwszym meczu turniejowym.'}</p>)}

        {tab === 'turnieje' && (ts.length ? <section>{ts.map((t) => <Card key={t.id} t={t} />)}</section> : <p>{past ? 'Z tego sezonu są tylko sumy, bez pojedynczych turniejów.' : 'W tym sezonie nie było jeszcze turnieju.'}</p>)}

        {tab === 'mecze' && (ms.length ? (
          <>
            <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Pokaż mecze gracza">
              <option value="">Wszyscy gracze</option>
              {[...new Set(ms.flatMap((m) => m.players as Id[]))].sort((a, b) => nameOf(d, a).localeCompare(nameOf(d, b), 'pl')).map((id) => <option key={id} value={id}>{nameOf(d, id)}</option>)}
            </select>
            <MatchList ms={shown} />
          </>
        ) : <p>{past ? 'Z tego sezonu są tylko sumy, bez pojedynczych meczów.' : 'Nie ma jeszcze rozegranych meczów.'}</p>)}

        {tab === 'statystyki' && (stats.length ? (
          <>
            {!past && <dl className="facts">
              <div><dt>Mecze</dt><dd>{sms.length}</dd></div>
              <div><dt>Partie</dt><dd>{frames}</dd></div>
              {timedFrames > 0 && <div><dt>Średnia partia</dt><dd>{minutes(time / timedFrames)}</dd></div>}
              {timed.length > 0 && <div><dt>Średni mecz</dt><dd>{minutes(time / timed.length)}</dd></div>}
            </dl>}
            <Tabs label="Sortuj według" value={sort} options={[['pct', 'Skuteczność'], ['won', 'Wygrane'], ['frames', 'Bilans partii']]} onChange={setSort} />
            <table>
              <thead><tr><th>Gracz</th><th><abbr title="Mecze: wygrane, remisy i przegrane">W–R–P</abbr></th><th><abbr title="Procent wygranych partii">%</abbr></th><th>Partie</th><th><abbr title="Bilans partii">+/−</abbr></th></tr></thead>
              <tbody>{stats.map((s, i) => (
                <tr key={s.id}><td><i>{i + 1}</i><a href={`#/gracz/${s.id}`}>{nameOf(d, s.id)}</a></td><td>{s.won}–{s.drawn}–{s.played - s.won - s.drawn}</td><td>{pct(s.ff, s.ff + s.fa)}</td><td>{s.ff}:{s.fa}</td><td>{signed(s.ff - s.fa)}</td></tr>
              ))}</tbody>
            </table>
            {bonus.length > 0 && (
              <section>
                <h2>Bonusy</h2>
                <table>
                  <thead><tr><th>Gracz</th><th>Z kija</th><th>Golden</th><th>Faule</th><th>Feniks</th></tr></thead>
                  <tbody>{bonus.map((s) => <tr key={s.id}><td><a href={`#/gracz/${s.id}`}>{nameOf(d, s.id)}</a></td>{[s.kij, s.golden, s.faule, s.phoenix].map((n, i) => <td key={i}>{n || '–'}</td>)}</tr>)}</tbody>
                </table>
              </section>
            )}
          </>
        ) : <p>Statystyki pojawią się po pierwszym meczu.</p>)}
      </main>
    </>
  )
}

function MatchList({ ms }: { ms: Match[] }) {
  const d = useData()
  const days = new Map<string, Match[]>()
  for (const m of ms) {
    const day = m.tournamentId ? d.tournaments[m.tournamentId].date : new Date(m.endedAt!).toLocaleDateString('sv')
    days.set(day, [...(days.get(day) ?? []), m])
  }
  return [...days].sort(([a], [b]) => b.localeCompare(a)).map(([day, xs]) => (
    <section key={day}><h2>{dateLabel(day)}</h2>
      {xs.map((m) => <MatchRow key={m.id} d={d} m={m} all={m.tournamentId ? tMatches(d, m.tournamentId) : [m]} note={m.tournamentId ? d.tournaments[m.tournamentId].name : undefined} />)}
    </section>
  ))
}

export function Gracz({ id }: { id: Id }) {
  const d = useData()
  const p = d.players[id]
  const [scope, setScope] = useState<'sezon' | 'all'>(() => (Object.values(d.matches).some((m) => m.seasonId === d.activeSeason && m.players.includes(id)) ? 'sezon' : 'all'))
  if (!p) return <><Header title="Nie ma takiego gracza" back="gracze" /><main /></>
  const ms = finished(Object.values(d.matches).filter((m) => m.players.includes(id) && (scope === 'all' || m.seasonId === d.activeSeason)))
  const past = Object.values(d.seasons).filter((x) => scope === 'all' || x.id === d.activeSeason).flatMap((x) => x.past ?? [])
  const s = playerStats(ms, past).get(id)
  const ranks = [undefined, ...GAMES].flatMap((g) => {
    const rank = ranking(d, d.activeSeason, g), pos = rank.findIndex((r) => r.id === id)
    return pos < 0 ? [] : [{ ...rank[pos], name: g ?? 'Wspólny', place: pos + 1, of: rank.length, pts: rank[pos].points }]
  })
  const rivals = new Map<Id, { w: number; r: number; l: number; ff: number; fa: number }>()
  for (const m of ms) {
    const me = m.players[0] === id ? 0 : 1, o = m.players[1 - me]!
    const r = rivals.get(o) ?? { w: 0, r: 0, l: 0, ff: 0, fa: 0 }
    if (m.winner === me) r.w++
    else if (m.winner === 'draw') r.r++
    else r.l++
    if (!m.walkover) { r.ff += m.score[me]; r.fa += m.score[1 - me] }
    rivals.set(o, r)
  }
  return (
    <>
      <Header title={p.name} back="gracze">{ranks[0] && <span className="meta">{ranks[0].place}. w rankingu</span>}</Header>
      <Tabs label="Zakres" value={scope} options={[['sezon', d.seasons[d.activeSeason].name], ['all', 'Wszystkie sezony']]} onChange={setScope} />
      <main>
        {!s ? <p>Brak rozegranych meczów.</p> : (
          <>
            <dl className="facts">
              <div><dt>Wygrane mecze</dt><dd>{s.won} z {s.played}</dd></div>
              {scope === 'sezon' && ranks[0] && <><div><dt>Puchary</dt><dd>{ranks[0].cups}</dd></div><div><dt>Finały</dt><dd>{ranks[0].finals}</dd></div><div><dt>Wygrane turnieje</dt><dd>{ranks[0].titles}</dd></div></>}
              {s.drawn > 0 && <div><dt>Remisy</dt><dd>{s.drawn}</dd></div>}
              <div><dt>Wygrane partie</dt><dd>{pct(s.ff, s.ff + s.fa)}</dd></div>
              <div><dt>Partie</dt><dd>{s.ff}:{s.fa}</dd></div>
              {ms.length > 0 && <><div><dt>Najdłuższa seria</dt><dd>{s.bestStreak}</dd></div>
              <div><dt>Mecze o jedną partię</dt><dd>{s.decidersWon} z {s.deciders}</dd></div></>}
              {([['Partie z kija', s.kij], ['Golden break', s.golden], ['Wygrane na faule', s.faule], ['Feniksy', s.phoenix]] as const).map(([l, n]) => n > 0 && <div key={l}><dt>{l}</dt><dd>{n}</dd></div>)}
              {s.timed > 0 && <div><dt>Średni mecz</dt><dd>{minutes(s.timeMs / s.timed)}</dd></div>}
            </dl>
            {scope === 'sezon' && ranks.length > 0 && (
              <section>
                <h2>Miejsce w rankingach</h2>
                <table>
                  <thead><tr><th>Ranking</th><th>Miejsce</th><th>Punkty</th></tr></thead>
                  <tbody>{ranks.map((r) => <tr key={r.name}><td>{r.name}</td><td>{r.place} z {r.of}</td><td><b>{points(r.pts)}</b></td></tr>)}</tbody>
                </table>
              </section>
            )}
            {ms.length > 0 && <section>
              <h2>Pojedynki</h2>
              <table>
                <thead><tr><th>Rywal</th><th><abbr title="Wygrane, remisy i przegrane">W–R–P</abbr></th><th>Partie</th></tr></thead>
                <tbody>{[...rivals].sort(([, a], [, b]) => b.w + b.r + b.l - a.w - a.r - a.l).map(([o, r]) => (
                  <tr key={o}><td><a href={`#/gracz/${o}`}>{nameOf(d, o)}</a></td><td>{r.w}–{r.r}–{r.l}</td><td>{r.ff}:{r.fa}</td></tr>
                ))}</tbody>
              </table>
            </section>}
            <MatchList ms={ms} />
          </>
        )}
      </main>
    </>
  )
}
