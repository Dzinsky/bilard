import { expect, it } from 'vitest'
import { playerStats, ranking } from './logic'
import { addPast, parseNames, parsePast } from './past'
import type { Data } from './types'

const row = (name: string, game: string, points: number, x = {}) => ({ name, game, points, won: 2, drawn: 1, lost: 1, ff: 7, fa: 5, kij: 0, phoenix: 0, golden: 0, faule: 0, cups: 1, finals: 0, titles: 0, ...x })
const file = { typ: 'bilard-sezon', id: 'p', name: 'Poprzedni', players: ['Ala', 'Ola', 'Ula'], rows: [row('ala', '8-ball', 10, { kij: 1, phoenix: 1 }), row('Ala', '9-ball', 5, { golden: 2 }), row('Ola', '9-ball', 12)] }
const D = { v: 1, players: { x: { id: 'x', name: 'Ala' } }, seasons: { s: { id: 's', name: 'S', createdAt: 9 } }, tournaments: {}, matches: {}, activeSeason: 's', settings: {} } as unknown as Data

it('sezon z samych sum: rankingi, statystyki, ponowne wczytanie', () => {
  const f = parsePast(JSON.stringify(file))!
  const d = { ...D, ...addPast(D, f) }
  expect(Object.values(d.players).map((p) => p.name)).toEqual(['Ala', 'Ola', 'Ula'])
  expect(ranking(d, 'p').map((r) => [d.players[r.id].name, r.points, r.bonus, r.cups])).toEqual([['Ala', 15, 7, 2], ['Ola', 12, 0, 1]])
  expect(ranking(d, 'p', '9-ball').map((r) => r.points)).toEqual([12, 5])
  expect(ranking(d, 's')).toEqual([])
  expect(playerStats([], d.seasons.p.past).get('x')).toMatchObject({ played: 8, won: 4, drawn: 2, ff: 14, fa: 10, golden: 2 })
  expect(d.seasons.p.createdAt).toBeLessThan(9)
  expect({ ...d, ...addPast(d, f) }).toEqual(d)
  expect(parsePast('{"v":1}')).toBeNull()
  expect(parsePast(JSON.stringify({ ...file, rows: [{ name: 'A', game: '8-ball' }] }))).toBeNull()
})

it('plik z samymi graczami', () => {
  expect(parseNames(JSON.stringify({ typ: 'bilard-gracze', players: [' Ala ', '', 5, 'Ola'] }))).toEqual(['Ala', 'Ola'])
  expect(parseNames(JSON.stringify(file))).toBeNull()
  expect(parseNames('x')).toBeNull()
})
