import Mecz from './screens/Mecz'
import Nowy, { Szybki } from './screens/Nowy'
import { Gracze, Ustawienia } from './screens/Reszta'
import Sezon, { Gracz } from './screens/Sezon'
import Start from './screens/Start'
import Turniej from './screens/Turniej'
import { useSaveError } from './store'
import { useRoute } from './ui'

const NAV = [['', 'Turnieje'], ['sezon', 'Sezon'], ['gracze', 'Gracze'], ['ustawienia', 'Ustawienia']]

export default function App() {
  const [page = '', id = ''] = useRoute()
  const error = useSaveError()
  const active = page === 'gracz' ? 'gracze' : ['t', 'nowy', 'szybki'].includes(page) ? '' : page
  return (
    <>
      {error && <p className="save-error" role="alert">Nie udało się zapisać danych na tym urządzeniu. Pobierz kopię w Ustawieniach, zanim zamkniesz aplikację.</p>}
      {page === 'm' ? <Mecz id={id} />
        : page === 't' ? <Turniej key={id} id={id} />
          : page === 'nowy' ? <Nowy />
            : page === 'szybki' ? <Szybki />
              : page === 'sezon' ? <Sezon />
                : page === 'gracze' ? <Gracze />
                  : page === 'gracz' ? <Gracz key={id} id={id} />
                    : page === 'ustawienia' ? <Ustawienia /> : <Start />}
      {page !== 'm' && <nav>{NAV.map(([p, l]) => <a key={p} href={`#/${p}`} aria-current={p === active ? 'page' : undefined}>{l}</a>)}</nav>}
    </>
  )
}
