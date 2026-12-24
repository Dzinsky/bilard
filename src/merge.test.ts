import { describe, expect, it } from 'vitest'
import { bracketMatches, drawGroups, newMatch, propagate } from './logic'
import { applyRows, changes, fromRecords, merge, same, toRecords, type Base, type Row } from './merge'
import type { Data, Match, Settings, Tournament } from './types'

const S: Settings = { shotSec: 30, extSec: 30, breakRule: 'alternate', sound: true }
const T = { id: 't', seasonId: 's', name: 'T', date: '2026-01-01', createdAt: 1, game: '8-ball', format: 'groups+ko', raceGroup: 3, raceKo: 3, limitMin: 45, tables: 4, advance: 2, thirdPlace: false, groups: drawGroups(['a', 'b', 'c', 'd'], 2) } as Tournament
const D = (matches: Match[] = []): Data => ({ v: 1, players: { a: { id: 'a', name: 'A' } }, seasons: { s: { id: 's', name: 'S', createdAt: 1 } }, tournaments: { t: T }, matches: Object.fromEntries(matches.map((m) => [m.id, m])), settings: S, activeSeason: 's' })
/** Udawany serwer z tą samą zasadą co zapisz(). */
function server() {
  const rows = new Map<string, Row>(); let rev = 0
  return {
    rows,
    push(d: Data, base: Base) {
      const conflicts: Row[] = [], next = { ...base }
      for (const c of changes(base, toRecords(d))) {
        const k = `${c.tbl}:${c.id}`, cur = rows.get(k)
        if ((cur?.rev ?? 0) !== c.base) { conflicts.push(structuredClone(cur!)); continue }
        rows.set(k, structuredClone({ tbl: c.tbl, id: c.id, data: c.data, deleted: c.deleted, rev: ++rev }))
        next[k] = { rev, data: structuredClone(c.data) }
      }
      return conflicts.length ? applyRows(d, next, conflicts) : { data: d, base: next }
    },
    pull: (d: Data, base: Base, since = 0) => applyRows(d, base, structuredClone([...rows.values()].filter((r) => r.rev > since))),
  }
}

describe('wspólna baza', () => {
  it('równość nie zależy od kolejności pól ani pustych pól', () => {
    expect(same({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1, d: undefined })).toBe(true)
    expect(same({ a: [1] }, { a: [1, 2] })).toBe(false)
    expect(same([], {})).toBe(false)
    expect(same(null, {})).toBe(false)
  })
  it('zamiana na rekordy i z powrotem niczego nie gubi, a dźwięk zostaje w telefonie', () => {
    const d = D([newMatch({ seasonId: 's', tournamentId: 't', game: '8-ball', raceTo: 3, limitMin: 45, stage: 'group', players: ['a', 'b'] }, S)])
    expect(fromRecords(toRecords(d), d)).toEqual(d)
    expect(JSON.stringify(toRecords(d)['meta:main'])).not.toContain('sound')
    expect(changes({}, toRecords(d)).map((c) => c.tbl)).toEqual(['seasons', 'players', 'tournaments', 'matches', 'meta'])
  })
  it('łączenie: różne pola razem, to samo pole wygrywa z telefonu, usunięcie wygrywa', () => {
    expect(merge({ a: 1, b: 1 }, { a: 2, b: 1 }, { a: 1, b: 3 })).toEqual({ a: 2, b: 3 })
    expect(merge({ a: 1 }, { a: 2 }, { a: 3 })).toEqual({ a: 2 })
    expect(merge({ a: 1 }, { a: 2 }, null)).toBeNull()
    expect(merge({ a: 1 }, null, { a: 2 })).toBeNull()
    expect(merge(null, { a: 1 }, { a: 2 })).toEqual({ a: 2 })
    expect(merge(null, { a: 1 }, null)).toEqual({ a: 1 }) // odtworzony po usunięciu
  })
  it('dwa telefony kończą naraz dwa półfinały: w finale są obaj zwycięzcy', () => {
    const srv = server()
    const start = D(bracketMatches(T, ['a', 'b', 'c', 'd'], S, 0))
    let A = srv.push(start, {}), B = srv.pull({ ...D(), tournaments: {}, players: {} }, {})
    const win = (d: Data, id: string): Data => ({ ...d, matches: Object.fromEntries(propagate(Object.values(d.matches).map((m) => (m.id === id ? { ...m, score: [3, 0] as [number, number], winner: 0 as const, endedAt: 1 } : m))).map((m) => [m.id, m])) })
    A = { ...A, data: win(A.data, 't-ko-0-0') }
    B = { ...B, data: win(B.data, 't-ko-0-1') }
    A = srv.push(A.data, A.base)
    B = srv.push(B.data, B.base)
    B = srv.push(B.data, B.base)
    A = srv.pull(A.data, A.base); B = srv.pull(B.data, B.base)
    expect(A.data.matches['t-ko-1-0'].players).toEqual(['a', 'c'])
    expect(same(A.data, B.data)).toBe(true)
    // wyliczony skład finału dosyła się w następnej rundzie i na tym koniec
    for (let i = 0; i < 2; i++) { A = srv.push(A.data, A.base); B = srv.pull(B.data, B.base); B = srv.push(B.data, B.base); A = srv.pull(A.data, A.base) }
    expect(same(A.data, B.data)).toBe(true)
    expect(changes(B.base, toRecords(B.data))).toEqual([])
    expect(changes(A.base, toRecords(A.data))).toEqual([])
  })
  it('mecze usuniętego turnieju znikają', () => {
    const d = D(bracketMatches(T, ['a', 'b', 'c', 'd'], S, 0)), srv = server()
    const A = srv.push(d, {})
    const x = applyRows(A.data, A.base, [{ tbl: 'tournaments', id: 't', data: T, deleted: true, rev: 999 }])
    expect(x.data.matches).toEqual({})
    expect(Object.keys(x.data.tournaments)).toEqual([])
  })
})
