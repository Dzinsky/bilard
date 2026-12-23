import { describe, expect, it } from 'vitest'
import * as L from './logic'
import type { Data, Match, Settings, Side, Tournament } from './types'

const S: Settings = { shotSec: 30, extSec: 30, breakRule: 'alternate', sound: true, points: [10, 7, 5, 4, 2, 1, 1] }
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)
const T = (o: Partial<Tournament> = {}): Tournament => ({
  id: 't', seasonId: 's', name: 'T', date: '2026-01-01', createdAt: 0, game: '8-ball', format: 'groups+ko', raceGroup: 3, raceKo: 5,
  limitMin: 45, tables: 2, advance: 2, thirdPlace: true, groups: [], ...o,
})
const win = (m: Match, w: Side, l = 1): Match => L.act.manual(m, w === 0 ? [m.raceTo, l] : [l, m.raceTo], 1000)
function playAll(ms: Match[], pick: (m: Match) => Side = () => 0): Match[] {
  for (;;) {
    const m = ms.find((x) => x.winner === null && x.players[0] && x.players[1])
    if (!m) return ms
    ms = L.propagate(ms.map((x) => (x === m ? win(m, pick(m)) : x)))
  }
}
const full = (t: Tournament, pick?: (m: Match) => Side) => {
  const g = playAll(L.groupMatches(t, S), pick)
  return playAll([...g, ...L.bracketMatches(t, L.koPositions(t, g), S, g.length)], pick)
}

describe('grupy', () => {
  it('każdy gra z każdym dokładnie raz i raz na kolejkę', () => {
    for (let n = 2; n <= 9; n++) {
      const rr = L.roundRobin(ids(n))
      expect(new Set(rr.flat().map((p) => [...p].sort().join())).size).toBe((n * (n - 1)) / 2)
      expect(rr.flat().length).toBe((n * (n - 1)) / 2)
      for (const r of rr) expect(new Set(r.flat()).size).toBe(r.length * 2)
    }
  })
  it('losowanie: 16 osób to 4 grupy po 4, a przy mniejszej liczbie grupy mają 3–5 osób', () => {
    expect(L.drawGroups(ids(16), L.groupCount(16)).map((g) => g.length)).toEqual([4, 4, 4, 4])
    for (let n = L.MIN_PLAYERS; n <= L.MAX_PLAYERS; n++) {
      const g = L.drawGroups(ids(n), L.groupCount(n))
      expect(g.flat().sort()).toEqual(ids(n).sort())
      for (const x of g) { expect(x.length).toBeGreaterThanOrEqual(3); expect(x.length).toBeLessThanOrEqual(6) }
    }
  })
  it('16 graczy: 24 mecze w grupach i 8 w drabince, bez wolnych losów', () => {
    const t = T({ groups: L.drawGroups(ids(16), 4) }), ms = full(t)
    expect(ms.filter((m) => m.stage === 'group').length).toBe(24)
    expect(ms.filter((m) => m.stage !== 'group').length).toBe(8)
    expect(ms.some((m) => m.bye)).toBe(false)
    expect(L.placements(t, ms).map((p) => p.place)).toEqual([1, 2, 3, 4, 5, 5, 5, 5, 9, 9, 9, 9, 13, 13, 13, 13])
  })
  it('trwa tylko turniej, który nie jest skończony', () => {
    const a = T({ id: 'a', createdAt: 1, groups: L.drawGroups(ids(16), 4) }), b = { ...a, id: 'b', createdAt: 2 }
    const d = (ms: Match[]) => ({ tournaments: { a, b }, matches: Object.fromEntries(ms.map((m) => [m.id, m])) }) as unknown as Data
    expect(L.currentTournament(d([...full(a), ...L.groupMatches(b, S)]))?.id).toBe('b')
    expect(L.currentTournament(d([...full(a), ...full(b)]))).toBeUndefined()
  })
  it('tabela: wygrane, bilans, potem mecz bezpośredni', () => {
    const mk = (a: string, b: string, s: [number, number]) => L.act.manual(L.newMatch({ seasonId: 's', game: '8-ball', raceTo: 3, limitMin: 0, stage: 'group', players: [a, b] }, S), s, 1)
    // b i c: po 1 wygranej... b wygrał z c, bilans równy
    const ms = [mk('b', 'c', [3, 2]), mk('a', 'b', [3, 1]), mk('c', 'd', [3, 2]), mk('a', 'c', [3, 2]), mk('b', 'd', [2, 3]), mk('a', 'd', [3, 0])]
    const r = L.standings(['a', 'c', 'b', 'd'], ms)
    expect(r[0].id).toBe('a')
    const eq = [mk('x', 'y', [3, 2]), mk('y', 'z', [3, 2]), mk('z', 'w', [3, 2]), mk('w', 'x', [3, 2])]
    expect(L.standings(['y', 'x'], eq.slice(0, 2)).map((q) => q.id)).toEqual(['x', 'y'])
    const two = [mk('x', 'y', [3, 2]), mk('w', 'x', [3, 1]), mk('y', 'w', [3, 2])] // x: -1, y: 0
    expect(L.standings(['x', 'y', 'w'], two)[2].id).toBe('x')
    const h = [mk('x', 'y', [3, 2]), mk('v', 'x', [3, 2]), mk('y', 'v', [3, 2]), mk('x', 'w', [3, 0]), mk('y', 'w', [3, 0]), mk('v', 'w', [3, 0])]
    expect(L.standings(['y', 'x', 'v', 'w'], h).at(-1)!.id).toBe('w')
  })
})

describe('drabinka', () => {
  it('rozstawienie standardowe', () => expect(L.seedOrder(8)).toEqual([0, 7, 3, 4, 1, 6, 2, 5]))
  it('w 1. rundzie nie grają osoby z jednej grupy, a z 2 grup spotkają się dopiero w finale', () => {
    for (let g = 2; g <= 8; g++) {
      const q = [0, 1].flatMap((p) => Array.from({ length: g }, (_, i) => ({ id: `${i}-${p}`, group: i })))
      const pos = L.placeInBracket(q)
      expect(pos.filter(Boolean).length).toBe(g * 2)
      for (let i = 0; i < pos.length; i += 2) {
        expect(pos[i] || pos[i + 1]).toBeTruthy()
        if (pos[i] && pos[i + 1]) expect(pos[i]!.split('-')[0]).not.toBe(pos[i + 1]!.split('-')[0])
      }
      if (g === 2 || g === 4) for (let i = 0; i < g; i++)
        expect(pos.indexOf(`${i}-0`) < pos.length / 2).not.toBe(pos.indexOf(`${i}-1`) < pos.length / 2)
    }
  })
  it('z grup wychodzi się na krzyż', () => {
    const low = (m: Match) => (m.players[0]! < m.players[1]! ? 0 : 1) as Side // wygrywa wcześniejszy alfabetycznie
    const t4 = T({ groups: ['a', 'b', 'c', 'd'].map((g) => [1, 2, 3, 4].map((i) => g + i)) })
    expect(L.koPositions(t4, playAll(L.groupMatches(t4, S), low))).toEqual(['a1', 'b2', 'c1', 'd2', 'b1', 'a2', 'd1', 'c2'])
    const t2 = T({ groups: t4.groups.slice(0, 2) })
    expect(L.koPositions(t2, playAll(L.groupMatches(t2, S), low))).toEqual(['a1', 'b2', 'b1', 'a2'])
  })
  it('każda liczba graczy kończy się kompletem miejsc', () => {
    for (let n = 2; n <= 20; n++) for (const thirdPlace of [true, false]) {
      const t = T({ format: 'ko', thirdPlace, groups: [ids(n)] })
      const ms = playAll(L.bracketMatches(t, L.placeInBracket(ids(n).map((id) => ({ id, group: -1 }))), S, 0), (m) => (m.id.charCodeAt(9) % 2) as Side)
      expect(L.status(t, ms)).toBe('done')
      const p = L.placements(t, ms)
      expect(p.map((x) => x.id).sort()).toEqual(ids(n).sort())
      expect(p.filter((x) => x.place === 1).length).toBe(1)
      expect(p.filter((x) => x.place === 2).length).toBe(1)
    }
  })
  it('grupy + drabinka: pełny turniej i miejsca', () => {
    for (let n = L.MIN_PLAYERS; n <= L.MAX_PLAYERS; n++) {
      const t = T({ groups: L.drawGroups(ids(n), L.groupCount(n)) })
      const ms = full(t)
      expect(L.status(t, ms)).toBe('done')
      const p = L.placements(t, ms)
      expect(new Set(p.map((x) => x.id)).size).toBe(n)
      expect(p.length).toBe(n)
      expect(p.slice(0, 4).map((x) => x.place)).toEqual([1, 2, 3, 4])
    }
  })
  it('poprawka wyniku zmienia gracza w następnej rundzie', () => {
    const t = T({ format: 'ko', groups: [ids(4)] })
    let ms = L.bracketMatches(t, ids(4), S, 0)
    const semi = ms.find((m) => m.round === 0 && m.slot === 0)!
    ms = L.propagate(ms.map((m) => (m.id === semi.id ? win(m, 0) : m)))
    const fin = () => ms.find((m) => m.stage === 'ko' && m.round === 1)!
    expect(fin().players[0]).toBe('p0')
    expect(ms.find((m) => m.stage === 'third')!.players[0]).toBe('p1')
    ms = L.propagate(ms.map((m) => (m.id === semi.id ? L.act.reopen(m) : m)))
    expect(fin().players[0]).toBeNull()
    expect(L.dependents(semi, ms).length).toBe(2)
  })
})

describe('stoły', () => {
  const t = T({ tables: 4, groups: ['a', 'b', 'c', 'd'].map((g) => [1, 2, 3, 4].map((i) => g + i)) })
  const start = (ms: Match[]) => {
    const up = L.nextUp(t, ms)
    return ms.map((m) => { const u = up.find((x) => x.m === m); return u ? L.act.start(m, 0, u.table) : m })
  }
  it('każda grupa ma swój stół', () => {
    const ms = L.groupMatches(t, S)
    expect(L.nextUp(t, ms).map((x) => [x.table, x.m.group])).toEqual([[1, 0], [2, 1], [3, 2], [4, 3]])
    const live = start(ms)
    expect(L.nextUp(t, live)).toEqual([])
    // Grupa B kończy pierwszy mecz: na stół 2 idzie znowu grupa B
    const next = live.map((m) => (L.isLive(m) && m.group === 1 ? win(m, 0) : m))
    expect(L.nextUp(t, next).map((x) => [x.table, x.m.group])).toEqual([[2, 1]])
  })
  it('stół grupy, która skończyła, bierze ta z największą liczbą meczów, z wolnymi graczami', () => {
    let n = 0
    const ms = start(L.groupMatches(t, S).map((m) => (m.group === 0 || (m.group === 1 && n++ < 2) ? win(m, 0) : m)))
    // A skończyła, więc B, C i D grają u siebie, a stół 1 bierze C (najwięcej meczów, najwcześniejsza)
    expect(ms.filter(L.isLive).map((m) => [m.table, m.group]).sort()).toEqual([[1, 2], [2, 1], [3, 2], [4, 3]])
    const playing = ms.filter(L.isLive).flatMap((m) => m.players)
    expect(new Set(playing).size).toBe(playing.length)
  })
  it('cały turniej da się rozegrać z samych podpowiedzi, przy każdej liczbie stołów i graczy', () => {
    for (let n = L.MIN_PLAYERS; n <= L.MAX_PLAYERS; n++) for (const tables of [1, 2, 3, 4, 5]) {
      const x = T({ tables, groups: L.drawGroups(ids(n), L.groupCount(n)) })
      let ms = L.groupMatches(x, S)
      for (let i = 0; L.status(x, ms) !== 'done'; i++) {
        expect(i).toBeLessThan(200)
        if (L.status(x, ms) === 'draw') ms = [...ms, ...L.bracketMatches(x, L.koPositions(x, ms), S, ms.length)]
        for (const u of L.nextUp(x, ms)) ms = ms.map((m) => (m === u.m ? L.act.start(m, 0, u.table) : m))
        const live = ms.filter(L.isLive)
        expect(new Set(live.map((m) => m.table)).size).toBe(live.length)
        expect(live.length).toBeGreaterThan(0)
        const end = live[i % live.length]
        ms = L.propagate(ms.map((m) => (m === end ? win(m, 0) : m)))
      }
    }
  })
})

describe('mecz', () => {
  const m0 = () => L.act.start(L.newMatch({ seasonId: 's', game: '9-ball', raceTo: 3, limitMin: 10, stage: 'friendly', players: ['a', 'b'] }, S), 0, 1)
  it('do X wygranych, cofanie i blokada po końcu', () => {
    let m = m0()
    for (const w of [0, 1, 0, 0] as Side[]) m = L.act.frame(m, w, 1000)
    expect(m.score).toEqual([3, 1])
    expect(L.leaderToWin(m, 1000)).toBe(0)
    expect(L.act.frame(m, 1, 1000)).toBe(m)
    expect(L.act.undo(m).score).toEqual([2, 1])
    expect(L.act.finish(m, 0, 90_000).accMs).toBe(1000)
  })
  it('po czasie wygrywa prowadzący, a remis = decydująca partia', () => {
    let m = L.act.frame(m0(), 0, 1000)
    expect(L.leaderToWin(m, 599_999)).toBeNull()
    expect(L.leaderToWin(m, 600_000)).toBe(0)
    m = L.act.frame(m, 1, 2000)
    expect(L.leaderToWin(m, 700_000)).toBeNull()
    expect(L.leaderToWin(L.act.frame(m, 1, 700_000), 700_000)).toBe(1)
  })
  it('pauza zatrzymuje czas', () => {
    const p = L.act.pause(m0(), 5000)
    expect(L.elapsed(p, 90_000)).toBe(5000)
    expect(L.elapsed(L.act.resume(p, 90_000), 91_000)).toBe(6000)
  })
  it('shot clock: start, jedno przedłużenie na partię, reset po partii', () => {
    let m = L.act.shotStart(m0(), 0)
    expect(L.shotLeft(m.shot, 10_000)).toBe(20_000)
    m = L.act.shotExtend(m, 0, 10_000)
    expect(L.shotLeft(m.shot, 10_000)).toBe(50_000)
    expect(L.act.shotExtend(m, 0, 10_000)).toBe(m)
    m = L.act.frame(m, 0, 11_000)
    expect(m.shot).toMatchObject({ endsAt: null, leftMs: 30_000, extUsed: [false, false] })
  })
  it('rozbicie naprzemienne i zwycięzca rozbija', () => {
    const m = L.act.frame(m0(), 0, 1)
    expect(L.breakerNow(m, 'alternate')).toBe(1)
    expect(L.breakerNow(m, 'winner')).toBe(0)
  })
})

describe('sezon', () => {
  it('ranking sumuje punkty za miejsca, tylko z ukończonych turniejów', () => {
    const t = T({ groups: [ids(4), ids(8).slice(4)] })
    const t2 = T({ id: 't2', groups: [ids(4)], format: 'groups' })
    const ms = [...full(t, (m) => (m.players[0]! < m.players[1]! ? 0 : 1)), ...L.groupMatches(t2, S)]
    const d = { tournaments: { t, t2 }, matches: Object.fromEntries(ms.map((m) => [m.id, m])), settings: S } as unknown as Data
    const r = L.ranking(d, 's')
    expect(r[0]).toMatchObject({ id: 'p0', points: 10, tournaments: 1, titles: 1 })
    expect(r.reduce((a, x) => a + x.points, 0)).toBe(10 + 7 + 5 + 4 + 4 * 2)
  })
  it('walkower: mecz tak, partie nie; wolny los wcale', () => {
    const m = L.newMatch({ seasonId: 's', game: '8-ball', raceTo: 5, limitMin: 0, stage: 'friendly', players: ['a', 'b'] }, S)
    const st = L.playerStats([L.act.walkover(m, 0, 1), { ...m, players: ['a', null], bye: true, winner: 0 }]).get('a')!
    expect(st).toMatchObject({ played: 1, won: 1, ff: 0 })
  })
})
