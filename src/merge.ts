// Czysta logika wspólnej bazy: zamiana danych na rekordy, porównywanie i łączenie zmian.
import { propagate } from './logic'
import type { Data, Match, Player, Season, Tournament } from './types'

export const TABLES = ['seasons', 'players', 'tournaments', 'matches', 'meta'] as const
export type Table = (typeof TABLES)[number]
export interface Row { tbl: Table; id: string; data: unknown; deleted: boolean; rev: number }
/** Ostatni znany stan rekordu w bazie; data = null: usunięty. */
export type Base = Record<string, { rev: number; data: unknown }>
export type Records = Record<string, unknown>
export interface Change { tbl: Table; id: string; data: unknown; deleted: boolean; base: number }

export const keyOf = (tbl: string, id: string) => `${tbl}:${id}`
const split = (key: string): [Table, string] => [key.slice(0, key.indexOf(':')) as Table, key.slice(key.indexOf(':') + 1)]

/** Równość niezależna od kolejności pól; brak pola = undefined. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false
  const x = a as Records, y = b as Records
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => same(x[k], y[k]))
}

export function toRecords(d: Data): Records {
  const out: Records = {}
  for (const t of ['seasons', 'players', 'tournaments', 'matches'] as const)
    for (const [id, x] of Object.entries(d[t])) out[keyOf(t, id)] = x
  // Dźwięk to ustawienie telefonu, nie klubu.
  const { shotSec, extSec, breakRule } = d.settings
  out['meta:main'] = { activeSeason: d.activeSeason, shotSec, extSec, breakRule }
  return out
}

/** Składa dane z rekordów; to, czego brakuje, bierze z cur. */
export function fromRecords(r: Records, cur: Data): Data {
  const pick = <T>(t: Table) => Object.fromEntries(Object.entries(r).filter(([k, x]) => x && k.startsWith(`${t}:`)).map(([k, x]) => [split(k)[1], x as T]))
  let seasons = pick<Season>('seasons')
  if (!Object.keys(seasons).length) seasons = cur.seasons
  const tournaments = pick<Tournament>('tournaments')
  const matches: Record<string, Match> = Object.fromEntries(Object.entries(pick<Match>('matches')).filter(([, m]) => !m.tournamentId || tournaments[m.tournamentId]))
  // Kto przeszedł dalej, wynika z wyników: dwa telefony mogły równocześnie skończyć dwa mecze.
  for (const t of Object.values(tournaments))
    for (const m of propagate(Object.values(matches).filter((x) => x.tournamentId === t.id))) matches[m.id] = m
  const { activeSeason, ...settings } = (r['meta:main'] ?? {}) as { activeSeason?: string }
  const newest = Object.values(seasons).sort((a, b) => b.createdAt - a.createdAt)[0].id
  return {
    v: 1, players: pick<Player>('players'), seasons, tournaments, matches,
    activeSeason: activeSeason && seasons[activeSeason] ? activeSeason : newest,
    settings: { ...cur.settings, ...settings },
  }
}

/** Zmiany z tego telefonu, których nie ma jeszcze w bazie. */
export function changes(base: Base, now: Records): Change[] {
  const out: Change[] = []
  for (const [key, data] of Object.entries(now))
    if (!base[key] || !same(base[key].data, data)) out.push({ tbl: split(key)[0], id: split(key)[1], data, deleted: false, base: base[key]?.rev ?? 0 })
  for (const [key, b] of Object.entries(base))
    if (b.data !== null && now[key] === undefined) out.push({ tbl: split(key)[0], id: split(key)[1], data: null, deleted: true, base: b.rev })
  return out.sort((a, b) => TABLES.indexOf(a.tbl) - TABLES.indexOf(b.tbl))
}

/** Łączy zmianę z telefonu ze zmianą z bazy, pole po polu. null = rekord usunięty. */
export function merge(base: unknown, local: unknown, remote: unknown): unknown {
  if (same(remote, base)) return local
  if (same(local, base)) return remote
  if (!local || !remote) return null // usunięcie wygrywa
  if (!base) return remote // ten sam rekord powstał w dwóch miejscach
  const b = base as Records, l = local as Records, r = remote as Records, out: Records = {}
  for (const k of new Set([...Object.keys(r), ...Object.keys(l)])) {
    const v = same(l[k], b[k]) ? r[k] : l[k]
    if (v !== undefined) out[k] = v
  }
  return out
}

/** Wprowadza rekordy z bazy do danych telefonu, zachowując niewysłane zmiany. */
export function applyRows(d: Data, base: Base, rows: Row[]): { data: Data; base: Base } {
  const next = { ...base }, rec = toRecords(d)
  for (const r of rows) {
    const key = keyOf(r.tbl, r.id), remote = r.deleted ? null : r.data
    if (next[key] && next[key].rev > r.rev) continue
    const x = merge(next[key]?.data ?? null, rec[key] ?? null, remote)
    if (x === null) delete rec[key]
    else rec[key] = x
    next[key] = { rev: r.rev, data: remote }
  }
  return { data: fromRecords(rec, d), base: next }
}
