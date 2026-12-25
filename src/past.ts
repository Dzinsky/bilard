// Sezony sprzed aplikacji: same sumy z arkusza, bez pojedynczych meczów.
import { uid } from './logic'
import { GAMES, type Data, type Game, type PastRow } from './types'

const FIELDS = ['points', 'won', 'drawn', 'lost', 'ff', 'fa', 'kij', 'phoenix', 'golden', 'faule', 'cups', 'finals', 'titles'] as const
interface PastFile { typ: 'bilard-sezon'; id: string; name: string; players: string[]; rows: (Omit<PastRow, 'id'> & { name: string })[] }

export function parsePast(json: string): PastFile | null {
  try {
    const f = JSON.parse(json) as PastFile
    if (f?.typ !== 'bilard-sezon' || !f.id || !f.name || !Array.isArray(f.players) || !Array.isArray(f.rows)) return null
    return f.rows.every((r) => r.name && GAMES.includes(r.game as Game) && FIELDS.every((k) => Number.isFinite(r[k]))) ? f : null
  } catch { return null }
}

/** Plik z samą listą graczy: {typ: 'bilard-gracze', players: [imiona]}. */
export function parseNames(json: string): string[] | null {
  try {
    const f = JSON.parse(json) as { typ: string; players: unknown[] }
    if (f?.typ !== 'bilard-gracze' || !Array.isArray(f.players)) return null
    const names = f.players.flatMap((x) => (typeof x === 'string' && x.trim() ? [x.trim().slice(0, 30)] : []))
    return names.length ? names : null
  } catch { return null }
}

/** Dokłada sezon do danych. Graczy łączy po imieniu; ponowne wczytanie podmienia tylko ten sezon. */
export function addPast(d: Data, f: PastFile): Pick<Data, 'players' | 'seasons'> {
  const players = { ...d.players }, low = (s: string) => s.trim().toLocaleLowerCase('pl')
  const ids = new Map(Object.values(players).map((p) => [low(p.name), p.id]))
  for (const name of [...f.players, ...f.rows.map((r) => r.name)]) if (!ids.has(low(name))) {
    const id = uid()
    players[id] = { id, name: name.trim() }
    ids.set(low(name), id)
  }
  const past = f.rows.map(({ name, game, ...r }): PastRow => ({ id: ids.get(low(name))!, game, ...Object.fromEntries(FIELDS.map((k) => [k, r[k]])) } as PastRow))
  const oldest = Math.min(...Object.values(d.seasons).filter((s) => s.id !== f.id).map((s) => s.createdAt))
  return { players, seasons: { ...d.seasons, [f.id]: { id: f.id, name: f.name, createdAt: d.seasons[f.id]?.createdAt ?? oldest - 1, past } } }
}
