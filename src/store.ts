import { useSyncExternalStore } from 'react'
import { propagate, uid } from './logic'
import type { Data, Id, Match, Tournament } from './types'

const KEY = 'bilard'

function empty(): Data {
  const id = uid()
  return {
    v: 1, players: {}, tournaments: {}, matches: {}, activeSeason: id,
    seasons: { [id]: { id, name: `Sezon ${new Date().getFullYear()}`, createdAt: Date.now() } },
    settings: { shotSec: 30, extSec: 30, breakRule: 'alternate', sound: true, koPoints: true },
  }
}

export function parse(json: string): Data | null {
  try {
    const d = JSON.parse(json) as Data
    return d?.v === 1 && d.players && d.matches && d.tournaments && d.seasons?.[d.activeSeason] && d.settings
      ? { ...d, settings: { ...d.settings, koPoints: d.settings.koPoints ?? true } } : null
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
export const update = (fn: (d: Data) => Partial<Data>) => setData({ ...data, ...fn(data) })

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
    return { matches: { ...matches, ...index(propagate(tMatches({ ...d, matches }, next.tournamentId!))) } }
  })
}
export const addMatches = (ms: Match[]) => update((d) => ({ matches: { ...d.matches, ...index(ms) } }))
export const removeMatches = (keep: (m: Match) => boolean) =>
  update((d) => ({ matches: index(Object.values(d.matches).filter(keep)) }))
export const saveTournament = (t: Tournament, ms: Match[]) =>
  update((d) => ({ tournaments: { ...d.tournaments, [t.id]: t }, matches: { ...d.matches, ...index(ms) } }))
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
