import Mecz from './screens/Mecz'
import Nowy, { Szybki } from './screens/Nowy'
import { Gracze, Ustawienia } from './screens/Reszta'
import { SecondWave } from './screens/Losowanie'
import { currentTournament } from './logic'
import Sezon, { Gracz } from './screens/Sezon'
import Start from './screens/Start'
import Turniej from './screens/Turniej'
import { useData, useSaveError } from './store'
import { CodeForm, CodeSheet } from './screens/Baza'
import { cloud, useCloud } from './sync'
import { Header, useRoute } from './ui'

const NAV = [['', 'Turniej'], ['sezon', 'Sezon'], ['gracze', 'Gracze'], ['ustawienia', 'Ustawienia']]

export default function App() {
  const [page = '', id = ''] = useRoute()
  const error = useSaveError()
  const d = useData(), now = currentTournament(d), c = useCloud()
  const locked = cloud && !c.editor && ['nowy', 'szybki', 'druga'].includes(page)
  const loading = cloud && !c.linked && c.status === 'start' && !Object.keys(d.players).length
  const active = page === 'gracz' ? 'gracze' : ['t', 'nowy', 'szybki', 'druga'].includes(page) ? '' : page
  return (
    <>
      {error && <p className="save-error" role="alert">Nie udało się zapisać danych na tym urządzeniu. Pobierz kopię w Ustawieniach, zanim zamkniesz aplikację.</p>}
      {cloud && c.editor && c.status !== 'ok' && c.status !== 'start' && c.pending > 0 && <p className="save-error" role="status">{c.status === 'offline' ? 'Brak internetu.' : 'Baza nie odpowiada.'} Wyniki są w tym telefonie i wyślą się same.</p>}
      <CodeSheet />
      {loading ? <><Header title="Bilard" /><main><p>Wczytuję wyniki…</p></main></>
        : locked ? <><Header title="Kod klubu" back="" /><main><CodeForm /></main></>
        : page === 'm' ? <Mecz id={id} />
        : page === 't' ? <Turniej key={id} id={id} />
          : page === 'nowy' ? <Nowy />
            : page === 'druga' && now?.waiting?.length ? <SecondWave key={now.id} t={now} />
            : page === 'szybki' ? <Szybki />
              : page === 'sezon' ? <Sezon />
                : page === 'gracze' ? <Gracze />
                  : page === 'gracz' ? <Gracz key={id} id={id} />
                    : page === 'ustawienia' ? <Ustawienia /> : <Start />}
      {page !== 'm' && <nav>{NAV.map(([p, l]) => <a key={p} href={`#/${p}`} aria-current={p === active ? 'page' : undefined}>{l}</a>)}</nav>}
    </>
  )
}
