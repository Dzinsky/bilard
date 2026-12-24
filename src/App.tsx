import Mecz from './screens/Mecz'
import Nowy, { Szybki } from './screens/Nowy'
import { Gracze, Ustawienia } from './screens/Reszta'
import { SecondWave } from './screens/Losowanie'
import { currentTournament } from './logic'
import Sezon, { Gracz } from './screens/Sezon'
import Start from './screens/Start'
import Turniej from './screens/Turniej'
import { useData, useSaveError } from './store'
import { useRoute } from './ui'

const NAV = [['', 'Turniej'], ['sezon', 'Sezon'], ['gracze', 'Gracze'], ['ustawienia', 'Ustawienia']]

export default function App() {
  const [page = '', id = ''] = useRoute()
  const error = useSaveError()
  const now = currentTournament(useData())
  const active = page === 'gracz' ? 'gracze' : ['t', 'nowy', 'szybki', 'druga'].includes(page) ? '' : page
  return (
    <>
      {error && <p className="save-error" role="alert">Nie udało się zapisać danych na tym urządzeniu. Pobierz kopię w Ustawieniach, zanim zamkniesz aplikację.</p>}
      {page === 'm' ? <Mecz id={id} />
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
