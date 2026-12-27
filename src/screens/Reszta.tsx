import { useState } from 'react'
import { playerStats, uid } from '../logic'
import { addPast, parseNames, parsePast } from '../past'
import { canEdit, cloud } from '../sync'
import { CloudSection, download } from './Baza'
import { addPlayer, getData, parse, setSound, update, useData } from '../store'
import { BONUSES, GAMES, PHOENIX, type Player, type Settings } from '../types'
import { ConfirmButton, Header, plural, Sheet, Stepper, Tabs } from '../ui'

export function Gracze() {
  const d = useData()
  const [name, setName] = useState('')
  const names = name.split(/[,;\n]/).map((x) => x.trim().slice(0, 30)).filter(Boolean)
  const [edit, setEdit] = useState<Player | null>(null)
  const stats = playerStats(Object.values(d.matches), Object.values(d.seasons).flatMap((s) => s.past ?? []))
  const list = Object.values(d.players).sort((a, b) => Number(!!a.archived) - Number(!!b.archived) || a.name.localeCompare(b.name, 'pl'))
  const used = (id: string) => Object.values(d.matches).some((m) => m.players.includes(id)) || Object.values(d.tournaments).some((t) => t.groups.flat().includes(id)) || Object.values(d.seasons).some((s) => s.past?.some((p) => p.id === id))
  const save = (p: Player) => update((x) => ({ players: { ...x.players, [p.id]: p } }))
  const clash = edit && list.some((p) => p.id !== edit.id && p.name.toLocaleLowerCase('pl') === edit.name.trim().toLocaleLowerCase('pl'))
  return (
    <>
      <Header title="Gracze" />
      <main>
        <form className="add" onSubmit={(e) => { e.preventDefault(); if (names.length && names.map(addPlayer).every(Boolean) && canEdit()) setName('') }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nowy gracz" aria-label="Imię nowego gracza" maxLength={1000} enterKeyHint="done" />
          <button type="submit" className="primary" disabled={!names.length}>{names.length > 1 ? `Dodaj ${names.length}` : 'Dodaj'}</button>
        </form>
        <p className="tip left">Kilka osób naraz: wpisz lub wklej imiona oddzielone przecinkami.</p>
        {!list.length && <p>Dodaj graczy tutaj albo przy tworzeniu turnieju.</p>}
        <ul className="list">{list.map((p) => {
          const s = stats.get(p.id)
          return (
            <li key={p.id} className={p.archived ? 'dim' : ''}>
              <a href={`#/gracz/${p.id}`}><strong>{p.name}</strong><small>{p.archived ? 'nie gra już · ' : ''}{s ? `${plural(s.played, 'mecz', 'mecze', 'meczów')}, wygrane ${s.won}` : 'bez meczów'}</small></a>
              <button type="button" className="quiet" aria-label={`Edytuj: ${p.name}`} onClick={() => setEdit(p)}>Edytuj</button>
            </li>
          )
        })}</ul>
      </main>
      {edit && (
        <Sheet title="Edytuj gracza" onClose={() => setEdit(null)}>
          <div className="stack">
            <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} aria-label="Imię" maxLength={30} />
            {clash && <small>Jest już gracz o tym imieniu.</small>}
            <button type="button" className="primary wide" disabled={!edit.name.trim() || !!clash} onClick={() => { save({ ...edit, name: edit.name.trim() }); setEdit(null) }}>Zapisz</button>
            {used(edit.id)
              ? <button type="button" onClick={() => { save({ ...d.players[edit.id], archived: !edit.archived }); setEdit(null) }}>{edit.archived ? 'Przywróć do listy' : 'Ukryj przy wyborze graczy'}</button>
              : <button type="button" className="danger" onClick={() => { update((x) => { const { [edit.id]: _, ...players } = x.players; return { players } }); setEdit(null) }}>Usuń gracza</button>}
          </div>
        </Sheet>
      )}
    </>
  )
}

export function Ustawienia() {
  const d = useData()
  const [msg, setMsg] = useState('')
  const [season, setSeason] = useState('')
  const set = (s: Partial<Settings>) => update((x) => ({ settings: { ...x.settings, ...s } }))
  const s = d.settings
  const file = (f: File) => f.text().then((txt) => {
    const names = parseNames(txt)
    if (names) {
      const before = Object.keys(getData().players).length
      if (!canEdit()) { update(() => ({})); return setMsg('Najpierw podaj kod klubu, potem wczytaj plik jeszcze raz.') }
      names.forEach(addPlayer)
      const n = Object.keys(getData().players).length - before
      return setMsg(n ? `Dodano: ${plural(n, 'gracz', 'gracze', 'graczy')}. Są w zakładce Gracze.` : 'Wszyscy z tego pliku są już na liście.')
    }
    const past = parsePast(txt)
    if (past) return setMsg(update((d) => addPast(d, past)) ? `Dodano „${past.name}”. Wybierz go w zakładce Sezon, w prawym górnym rogu.` : 'Najpierw podaj kod klubu, potem wczytaj plik jeszcze raz.')
    const x = parse(txt)
    if (!x) return setMsg('To nie jest kopia zapasowa tej aplikacji. Nic nie zmieniono.')
    setMsg(update(() => x) ? 'Kopia wczytana.' : 'Najpierw podaj kod klubu, potem wczytaj plik jeszcze raz.')
  })
  return (
    <>
      <Header title="Ustawienia" />
      <main>
        {cloud && <CloudSection />}
        <section>
          <h2>Mecz</h2>
          <Stepper label="Czas na uderzenie" value={s.shotSec} min={10} max={120} step={5} format={(v) => `${v} s`} onChange={(v) => set({ shotSec: v })} />
          <Stepper label="Przedłużenie" value={s.extSec} min={5} max={120} step={5} format={(v) => `${v} s`} onChange={(v) => set({ extSec: v })} />
          <small>Dotyczy nowych turniejów i meczów.</small>
          <Tabs label="Rozbicie" value={s.breakRule} options={[['alternate', 'Rozbicie na zmianę'], ['winner', 'Rozbija zwycięzca']]} onChange={(breakRule) => set({ breakRule })} />
          <label className="check"><input type="checkbox" checked={s.sound} onChange={(e) => setSound(e.target.checked)} />Dźwięk zegara</label>
        </section>
        <section>
          <h2>Punktacja</h2>
          <ul className="rules">
            <li>Zwycięzca turnieju może zdobyć 30 pkt, nie licząc bonusów.</li>
            <li>Mecz w drabince jest zawsze za 5 pkt. Reszta dzieli się po równo na mecze w grupie, np. przy 2 grupach po 6 osób mecz w grupie jest za 4 pkt.</li>
            <li>Połowa punktów jest za wygraną, a gdy mecz skończył czas, ćwierć. Drugą połowę dzielą gracze według wygranych partii.</li>
            <li>Remis: po połowie. Walkower: wszystkie punkty dla rywala.</li>
            <li>Bonusy, tylko do rankingu: {GAMES.map((g) => `${g}: ${BONUSES[g].map((b) => `${b.label.toLowerCase()} +${b.pts}`).join(', ')}`).join('; ')}. </li>
            <li>Feniks, +{PHOENIX} do rankingu: wygrana od stanu do zera, gdy rywalowi brakowało jednej partii (0:2 w meczu do 3, 0:3 do 4, 0:4 do 5).</li>
            <li>Równe punkty w grupie: mecz bezpośredni, potem shoot-out.</li>
          </ul>
        </section>
        <section>
          <h2>Sezony</h2>
          <select value={d.activeSeason} aria-label="Bieżący sezon" onChange={(e) => update(() => ({ activeSeason: e.target.value }))}>
            {Object.values(d.seasons).filter((x) => !x.past || x.id === d.activeSeason).sort((a, b) => b.createdAt - a.createdAt).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <form className="add" onSubmit={(e) => {
            e.preventDefault()
            const id = uid()
            update((x) => ({ seasons: { ...x.seasons, [id]: { id, name: season.trim(), createdAt: Date.now() } }, activeSeason: id }))
            setSeason('')
          }}>
            <input value={season} onChange={(e) => setSeason(e.target.value)} placeholder="Nazwa nowego sezonu" aria-label="Nazwa nowego sezonu" maxLength={40} />
            <button type="submit" disabled={!season.trim()}>Zacznij</button>
          </form>
        </section>
        <section>
          <h2>Dane</h2>
          <p>{cloud ? 'Kopia zawiera wszystkie wspólne dane.' : 'Na razie wszystko jest zapisane tylko na tym urządzeniu. Pobieraj kopię po każdym turnieju.'}</p>
          <div className="row">
            <button type="button" onClick={() => download(JSON.stringify(getData()), 'bilard')}>Pobierz kopię</button>
            <label className="btn">Wczytaj kopię<input type="file" accept=".json,application/json" className="sr" onChange={(e) => { const f = e.target.files?.[0]; if (f) void file(f); e.target.value = '' }} /></label>
          </div>
          <small>Wczytanie kopii zastępuje obecne dane{cloud ? ' u wszystkich' : ''}.</small>
          {msg && <p role="status">{msg}</p>}
          <ConfirmButton label="Usuń wszystkie dane" question={`Znikną wszyscy gracze, turnieje i mecze${cloud ? ', u wszystkich w klubie' : ''}. Ustawienia zostaną. Tego nie da się cofnąć.`} action="Usuń wszystko"
            onConfirm={() => { if (update((x) => ({ players: {}, tournaments: {}, matches: {}, seasons: Object.fromEntries(Object.entries(x.seasons).filter(([id, s]) => !s.past || id === x.activeSeason).map(([id, { past: _, ...s }]) => [id, s])) }))) setMsg('Dane usunięte.') }} />
        </section>
        {canEdit() && <section>
          <h2>Inne</h2>
          <a className="btn" href="./mafia/">Przełącz na mafię</a>
        </section>}
      </main>
    </>
  )
}
