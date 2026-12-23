import { demo } from '../demo'
import { isLive, placements, status } from '../logic'
import { setData, tMatches, useData } from '../store'
import type { Tournament } from '../types'
import { dateLabel, Header, MatchRow, nameOf } from '../ui'

export default function Start() {
  const d = useData()
  const ts = Object.values(d.tournaments).filter((t) => t.seasonId === d.activeSeason).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
  const live = Object.values(d.matches).filter(isLive)
  const isEmpty = !Object.keys(d.players).length && !ts.length
  return (
    <>
      <Header title="Turnieje"><span className="meta">{d.seasons[d.activeSeason].name}</span></Header>
      <main>
        <div className="row">
          <a className="btn primary" href="#/nowy">Nowy turniej</a>
          <a className="btn" href="#/szybki">Szybki mecz</a>
        </div>
        {live.length > 0 && <section><h2>Teraz grają</h2>{live.map((m) => <MatchRow key={m.id} d={d} m={m} all={m.tournamentId ? tMatches(d, m.tournamentId) : [m]} />)}</section>}
        {ts.length > 0 && <section><h2>W tym sezonie</h2>{ts.map((t) => <Card key={t.id} t={t} />)}</section>}
        {isEmpty && (
          <section className="empty">
            <h2>Zacznij od pierwszego turnieju</h2>
            <p>Dodasz graczy, a aplikacja rozlosuje grupy i ułoży kolejność meczów.</p>
            <button type="button" onClick={() => setData(demo(d))}>Obejrzyj na przykładowych danych</button>
          </section>
        )}
      </main>
    </>
  )
}

function Card({ t }: { t: Tournament }) {
  const d = useData()
  const ms = tMatches(d, t.id).filter((m) => !m.bye)
  const st = status(t, ms)
  const first = placements(t, ms).find((p) => p.place === 1)
  const text = {
    done: `Wygrywa ${nameOf(d, first?.id)}`,
    draw: 'Grupy rozegrane, czas na drabinkę',
    ko: `Drabinka, rozegrane ${ms.filter((m) => m.winner !== null).length} z ${ms.length}`,
    groups: `Grupy, rozegrane ${ms.filter((m) => m.winner !== null).length} z ${ms.length}`,
  }[st]
  return (
    <a className="card" href={`#/t/${t.id}`}>
      <strong>{t.name}</strong>
      <span>{dateLabel(t.date)} · {t.game} · {t.groups.flat().length} graczy</span>
      <em className={st === 'done' ? 'gold' : ''}>{text}</em>
    </a>
  )
}
