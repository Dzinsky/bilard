import { useSyncExternalStore } from 'react'
import { settle, uid, valueOf } from './logic'
import type { Data, Id, Match, Tournament } from './types'

const KEY: string = import.meta.env.VITE_KEY ?? 'bilard' // inny klucz = osobne dane, np. w pliku testowym

function empty(): Data {
  const id = uid()
  return {
    v: 1, players: {}, tournaments: {}, matches: {}, activeSeason: id,
    seasons: { [id]: { id, name: `Sezon ${new Date().getFullYear()}`, createdAt: Date.now() } },
    settings: { shotSec: 30, extSec: 30, breakRule: 'alternate', sound: true },
  }
}

export function parse(json: string): Data | null {
  try {
    const d = JSON.parse(json) as Data
    if (d?.v !== 1 || !d.players || !d.matches || !d.tournaments || !d.seasons?.[d.activeSeason] || !d.settings) return null
    // Starsze zapisy miały limit czasu także w drabince.
    for (const m of Object.values(d.matches)) if (m.stage === 'ko' || m.stage === 'third') m.limitMin = 0
    // Starsze zapisy nie miały wartości meczu w grupie.
    for (const m of Object.values(d.matches))
      if (m.stage === 'group' && m.value === undefined && m.tournamentId && d.tournaments[m.tournamentId]) m.value = valueOf(d.tournaments[m.tournamentId], m.group)
    return d
  } catch { return null }
}

function load(): Data {
  let raw: string | null = null
  try { raw = localStorage.getItem(KEY) } catch { /* brak dostępu do pamięci */ }
  if (!raw) return empty()
  const d = parse(raw)
  if (d) return d
  // Nie nadpisuj po cichu danych, których nie umiemy odczytać.
  try { localStorage.setItem(`${KEY}-uszkodzone-${Date.now()}`, raw) } catch { /* trudno */ }
  return empty()
}

let data = load()
let saveError = false
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

export const getData = () => data
export const useData = () => useSyncExternalStore(subscribe, getData)
export const useSaveError = () => useSyncExternalStore(subscribe, () => saveError)

export function setData(d: Data) {
  data = d
  try { localStorage.setItem(KEY, JSON.stringify(d)); saveError = false } catch { saveError = true }
  emit()
}
/** Bez kodu klubu wspólnych danych nie można zmieniać (sync.ts). */
let guard = () => true
export const setGuard = (g: () => boolean) => { guard = g }
export const onChange = (f: () => void) => { subs.add(f) }
export const update = (fn: (d: Data) => Partial<Data>) => { const ok = guard(); if (ok) setData({ ...data, ...fn(data) }); return ok }
export const setSound = (sound: boolean) => setData({ ...data, settings: { ...data.settings, sound } })
/** Czyta dane od nowa, gdy zapisała je druga karta. */
export function reload() {
  const d = parse(localStorage.getItem(KEY) ?? '')
  if (d) { data = d; emit() }
}

// Ta sama aplikacja otwarta w drugiej karcie
addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue) return
  const d = parse(e.newValue)
  if (d) { data = d; emit() }
})

export const tMatches = (d: Data, tid: Id) =>
  Object.values(d.matches).filter((m) => m.tournamentId === tid).sort((a, b) => a.order - b.order)

const index = (ms: Match[]) => Object.fromEntries(ms.map((m) => [m.id, m]))

export function updateMatch(id: Id, fn: (m: Match) => Match) {
  update((d) => {
    const next = fn(d.matches[id])
    const matches = { ...d.matches, [id]: next }
    if (next.stage !== 'ko') return { matches }
    return { matches: { ...matches, ...index(settle(d.tournaments[next.tournamentId!], tMatches({ ...d, matches }, next.tournamentId!), Date.now())) } }
  })
}
export const addMatches = (ms: Match[]) => update((d) => ({ matches: { ...d.matches, ...index(ms) } }))
export const removeMatches = (keep: (m: Match) => boolean) =>
  update((d) => ({ matches: index(Object.values(d.matches).filter(keep)) }))
export const saveTournament = (t: Tournament, ms: Match[]) =>
  update((d) => ({ tournaments: { ...d.tournaments, [t.id]: t }, matches: { ...d.matches, ...index(ms) } }))
/** Zmienia skład turnieju: ms to komplet jego meczów, pozostałe znikają. */
export const replaceTournament = (t: Tournament, ms: Match[]) =>
  update((d) => ({ tournaments: { ...d.tournaments, [t.id]: t }, matches: { ...index(Object.values(d.matches).filter((m) => m.tournamentId !== t.id)), ...index(ms) } }))
/** Ktoś z drugiej tury przyszedł. */
export const arrive = (tid: Id, ids: Id[]) => update((d) => {
  const t = d.tournaments[tid], late = t.late?.filter((x) => !ids.includes(x))
  return { tournaments: { ...d.tournaments, [tid]: { ...t, late: late?.length ? late : undefined } } }
})
/** Zapisuje kolejność z shoot-outu; order = null usuwa wynik dla tych graczy. */
export const saveShootout = (tid: Id, ids: Id[], order: Id[] | null) => update((d) => {
  const t = d.tournaments[tid]
  const rest = (t.shootouts ?? []).filter((x) => !(x.length === ids.length && x.every((p) => ids.includes(p))))
  return { tournaments: { ...d.tournaments, [tid]: { ...t, shootouts: order ? [...rest, order] : rest } } }
})
export function removeTournament(id: Id) {
  update((d) => {
    const { [id]: _, ...tournaments } = d.tournaments
    return { tournaments, matches: index(Object.values(d.matches).filter((m) => m.tournamentId !== id)) }
  })
}
export function addPlayer(name: string): Id | null {
  const n = name.trim().replace(/\s+/g, ' ')
  if (!n) return null
  const same = Object.values(data.players).find((p) => p.name.toLocaleLowerCase('pl') === n.toLocaleLowerCase('pl'))
  const id = same?.id ?? uid()
  update((d) => ({ players: { ...d.players, [id]: { id, name: same?.name ?? n } } }))
  return id
}
