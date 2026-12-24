import { demo } from '../demo'
import { currentTournament, placements } from '../logic'
import { setData, tMatches, useData } from '../store'
import { cloud } from '../sync'
import type { Tournament } from '../types'
import { dateLabel, Header, nameOf } from '../ui'
import Turniej, { LiveFriendlies } from './Turniej'

/** Ekran główny: trwający turniej, a między turniejami ostatni wynik i start nowego. */
export default function Start() {
  const d = useData()
  const current = currentTournament(d)
  if (current) return <Turniej key={current.id} id={current.id} home />
  const last = Object.values(d.tournaments).sort((a, b) => b.createdAt - a.createdAt)[0] as Tournament | undefined
  return (
    <>
      <Header title="Turniej"><span className="meta">{d.seasons[d.activeSeason].name}</span></Header>
      <main>
        <a className="btn primary big" href="#/nowy">Nowy turniej</a>
        <a className="btn" href="#/szybki">Szybki mecz poza turniejem</a>
        <LiveFriendlies />
        {last && <section><h2>Ostatni turniej</h2><Card t={last} /></section>}
        {!last && !Object.keys(d.players).length && (
          <section className="empty">
            <h2>Zacznij od pierwszego turnieju</h2>
            <p>Wybierzesz do 16 graczy, a aplikacja rozlosuje 4 grupy i ułoży kolejność meczów.</p>
            {!cloud && <button type="button" onClick={() => setData(demo(d))}>Obejrzyj na przykładowych danych</button>}
          </section>
        )}
      </main>
    </>
  )
}

export function Card({ t }: { t: Tournament }) {
  const d = useData()
  const first = placements(t, tMatches(d, t.id)).find((p) => p.place === 1)
  return (
    <a className="card" href={`#/t/${t.id}`}>
      <strong>{t.name}</strong>
      <span>{dateLabel(t.date)} · {t.game} · {t.groups.flat().length} graczy</span>
      {first ? <em className="gold">Wygrywa {nameOf(d, first.id)}</em> : <em>Trwa</em>}
    </a>
  )
}
