import { describe, expect, it } from 'vitest'
import * as L from './logic'
import type { Data, Match, Settings, Side, Tournament } from './types'

const S: Settings = { shotSec: 30, extSec: 30, breakRule: 'alternate', sound: true }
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
  it('bez meczu o 3. miejsce: 7 meczów drabinki i dwa trzecie miejsca', () => {
    const t = T({ thirdPlace: false, groups: L.drawGroups(ids(16), 4) }), ms = full(t)
    expect(ms.filter((m) => m.stage !== 'group').length).toBe(7)
    expect(L.placements(t, ms).slice(0, 5).map((p) => p.place)).toEqual([1, 2, 3, 3, 5])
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
  const mk = (a: string, b: string, s: [number, number], raceTo = 3) => L.act.manual(L.newMatch({ seasonId: 's', game: '8-ball', raceTo, limitMin: 0, stage: 'group', players: [a, b] }, S), s, 1)
  it('punkty za mecz: wygrana, wygrana na czas, remis, walkower', () => {
    expect(L.matchPoints(mk('a', 'b', [3, 0]))).toEqual([5, 0])
    expect(L.matchPoints(mk('a', 'b', [1, 3]))).toEqual([0.625, 4.375])
    expect(L.matchPoints(mk('a', 'b', [3, 2]))).toEqual([4, 1])
    expect(L.matchPoints(mk('a', 'b', [3, 1], 4))).toEqual([3.125, 0.625]) // na czas
    expect(L.matchPoints(mk('a', 'b', [2, 2]))).toEqual([2.5, 2.5])
    expect(L.matchPoints(mk('a', 'b', [0, 0]))).toEqual([2.5, 2.5])
    expect(L.matchPoints(L.act.walkover(mk('a', 'b', [0, 0]), 1, 1))).toEqual([0, 5])
    expect(L.matchPoints(L.newMatch({ seasonId: 's', game: '8-ball', raceTo: 3, limitMin: 0, stage: 'group' }, S))).toEqual([0, 0])
  })
  it('tabela układa się według punktów, a nie liczby wygranych', () => {
    const { rows } = L.groupTable(['x', 'y'], [mk('x', 'p', [1, 0]), mk('x', 'q', [1, 0]), mk('y', 'p', [3, 0]), mk('y', 'q', [1, 1]), mk('y', 'z', [2, 2])])
    expect(rows.map((q) => [q.id, q.pts, q.won, q.drawn])).toEqual([['y', 10, 1, 2], ['x', 7.5, 2, 0]])
  })
  it('równe punkty: mecz bezpośredni, bez shoot-outu', () => {
    const r = L.groupTable(['y', 'x'], [mk('x', 'y', [3, 2]), mk('p', 'x', [3, 2]), mk('y', 'q', [3, 2])])
    expect(r.rows.map((q) => q.id)).toEqual(['x', 'y'])
    expect(r.ties).toEqual([])
  })
  it('równe punkty i remis bezpośredni: shoot-out', () => {
    const ms = [mk('x', 'y', [1, 1]), mk('x', 'z', [3, 0]), mk('y', 'z', [3, 0])]
    expect(L.groupTable(['x', 'y', 'z'], ms).ties).toEqual([{ ids: ['x', 'y'], from: 0 }])
    const r = L.groupTable(['x', 'y', 'z'], ms, [['y', 'x']])
    expect(r.rows.map((q) => q.id)).toEqual(['y', 'x', 'z'])
    expect(r.ties).toEqual([])
  })
  it('trzy osoby w kółko: shoot-out całej trójki; wynik innej pary się nie liczy', () => {
    const ms = [mk('x', 'y', [3, 1]), mk('y', 'z', [3, 1]), mk('z', 'x', [3, 1]), ...['x', 'y', 'z'].map((p) => mk(p, 'w', [3, 0]))]
    expect(L.groupTable(['x', 'y', 'z', 'w'], ms, [['y', 'x']]).ties).toEqual([{ ids: ['x', 'y', 'z'], from: 0 }])
    expect(L.groupTable(['x', 'y', 'z', 'w'], ms, [['z', 'x', 'y']]).rows.map((q) => q.id)).toEqual(['z', 'x', 'y', 'w'])
  })
  it('shoot-out jest potrzebny tylko, gdy decyduje o awansie lub drabince, i dopiero po meczach grupy', () => {
    const t = T({ groups: [['a', 'b', 'c', 'd']] })
    const top = [mk('a', 'b', [3, 0]), mk('a', 'c', [3, 0]), mk('a', 'd', [3, 0]), mk('b', 'c', [3, 0]), mk('b', 'd', [3, 0])]
    expect(L.pendingShootouts(t, [...top, mk('c', 'd', [1, 1])])).toEqual([]) // remis o 3. miejsce
    const second = [mk('a', 'b', [3, 0]), mk('a', 'c', [3, 0]), mk('a', 'd', [3, 0]), mk('b', 'c', [1, 1]), mk('b', 'd', [3, 0])]
    const last = mk('c', 'd', [3, 0])
    expect(L.pendingShootouts(t, [...second, L.act.reopen(last)])).toEqual([])
    expect(L.pendingShootouts(t, [...second, last])).toEqual([{ group: 0, ids: ['b', 'c'] }])
    expect(L.pendingShootouts({ ...t, shootouts: [['c', 'b']] }, [...second, last])).toEqual([])
    expect(L.standings({ ...t, shootouts: [['c', 'b']] }, [...second, last], 0).map((x) => x.id)).toEqual(['a', 'c', 'b', 'd'])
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
  it('przy 2 grupach dodatkowe stoły dzielą się po równo', () => {
    const u = T({ tables: 4, groups: ['a', 'b'].map((g) => [1, 2, 3, 4, 5, 6].map((i) => g + i)) })
    expect(L.nextUp(u, L.groupMatches(u, S)).map((x) => [x.table, x.m.group])).toEqual([[1, 0], [2, 1], [3, 0], [4, 1]])
  })
  it('stół grupy, która skończyła, bierze ta z największą liczbą meczów, z wolnymi graczami', () => {
    let n = 0
    const ms = start(L.groupMatches(t, S).map((m) => (m.group === 0 || (m.group === 1 && n++ < 2) ? win(m, 0) : m)))
    // A skończyła, więc B, C i D grają u siebie, a stół 1 bierze C (najwięcej meczów, najwcześniejsza)
    expect(ms.filter(L.isLive).map((m) => [m.table, m.group]).sort()).toEqual([[1, 2], [2, 1], [3, 2], [4, 3]])
    const playing = ms.filter(L.isLive).flatMap((m) => m.players)
    expect(new Set(playing).size).toBe(playing.length)
  })
  /** Rozgrywa grupy na własnych stołach i ustawia drabinkę. */
  const bracket = () => {
    const g = L.groupMatches(t, S).map((m) => win(L.act.start(m, 0, m.group + 1), m.players[0]! < m.players[1]! ? 0 : 1))
    return [...g, ...L.bracketMatches({ ...t, thirdPlace: false }, L.koPositions(t, g), S, 100)]
  }
  const ko = (ms: Match[], round: number, slot: number) => ms.find((m) => m.stage === 'ko' && m.round === round && m.slot === slot)!
  const end = (ms: Match[], round: number, slot: number, w: Side) => L.propagate(ms.map((m) => (m === ko(ms, round, slot) ? win(m, w) : m)))
  const up = (ms: Match[]) => L.nextUp(t, ms).map((x) => [x.table, x.m.round, x.m.slot])
  it('ćwierćfinały: A i B na stołach 3 i 4, C i D na 1 i 2', () => {
    const x = L.nextUp(t, bracket())
    expect(x.map((u) => [u.table, u.m.players.map((p) => p![0]).sort().join('')])).toEqual([[1, 'cd'], [2, 'cd'], [3, 'ab'], [4, 'ab']])
  })
  it('półfinał czeka na nowy dla obu graczy stół, a gdy go nie ma, bierze najmniej ograny', () => {
    let ms = start(bracket())
    ms = end(end(ms, 0, 0, 0), 0, 1, 0) // A1 (stoły 1, 3) i C1 (3, 1): nowe są 2 i 4, oba zajęte
    expect(L.waitsFor(t, ms, ko(ms, 1, 0))).toEqual([2, 4])
    expect(up(ms)).toEqual([])
    expect([1, 3]).toContain(L.tableFor(t, ms, ko(ms, 1, 0))) // ręcznie można zacząć od razu
    ms = end(ms, 0, 2, 0) // zwalnia się 4
    expect(up(ms)).toEqual([[4, 1, 0]])
    ms = end(ms, 0, 3, 0)
    ms = start(ms)
    for (const s of [0, 1]) {
      const m = ko(ms, 1, s)
      expect(ms.some((x) => x !== m && x.table === m.table && x.players.some((p) => m.players.includes(p)))).toBe(false)
    }
    ms = end(end(ms, 1, 0, 0), 1, 1, 0)
    expect(up(ms).length).toBe(1)
  })
  it('wynik wpisany ręcznie liczy się jak mecz na stole grupy', () => {
    const own = bracket(), hand = own.map((m) => (m.stage === 'group' ? { ...m, table: null, startedAt: null } : m))
    const semi = (ms: Match[]) => { ms = start(ms); for (let s = 0; s < 4; s++) ms = end(ms, 0, s, 0); return up(ms) }
    expect(semi(hand)).toEqual(semi(own))
  })
  it('każdy wynik ćwierćfinałów: półfinał jest na nowym stole zawsze, gdy taki istnieje i nie chcą go oba', () => {
    for (let k = 0; k < 16; k++) {
      let ms = start(bracket())
      for (let s = 0; s < 4; s++) ms = end(ms, 0, s, ((k >> s) & 1) as Side)
      const u = L.nextUp(t, ms)
      expect(u.length).toBe(2)
      const fresh = (m: Match) => [1, 2, 3, 4].filter((n) => !ms.some((x) => x.table === n && x.players.some((p) => m.players.includes(p))))
      const f = u.map((x) => fresh(x.m)), can = new Set(f.flat()).size >= 2
      u.forEach((x, i) => { if (f[i].length && (can || !f[1 - i].length)) expect(f[i]).toContain(x.table) })
    }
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
    expect(L.outcome(m, 1000)).toBe(0)
    expect(L.act.frame(m, 1, 1000)).toBe(m)
    expect(L.act.undo(m).score).toEqual([2, 1])
    expect(L.act.finish(m, 0, 90_000).accMs).toBe(1000)
  })
  it('po czasie wygrywa prowadzący; w drabince czas niczego nie kończy', () => {
    let m = L.act.frame(m0(), 0, 1000)
    expect(L.outcome(m, 599_999)).toBeNull()
    expect(L.outcome(m, 600_000)).toBe(0)
    m = L.act.frame(m, 1, 2000)
    expect(L.outcome(m, 599_999)).toBeNull()
    expect(L.outcome(m, 700_000)).toBe('draw')
    expect(L.outcome({ ...m, stage: 'group' }, 700_000)).toBe('draw')
    for (const stage of ['ko', 'third'] as const) {
      expect(L.outcome({ ...m, stage }, 700_000)).toBeNull()
      expect(L.outcome(L.act.frame({ ...m, stage }, 1, 700_000), 700_000)).toBeNull() // 1:2, gra do 3
    }
    expect(L.act.finish(m, 'draw', 700_000)).toMatchObject({ winner: 'draw', endedAt: 700_000 })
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

describe('wartość meczów', () => {
  const low = (m: Match) => (m.players[0]! < m.players[1]! ? 0 : 1) as Side
  const pad = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i))
  const best = (t: Tournament) => {
    // wszystkie mecze do zera: zwycięzca zbiera maksimum
    let ms = L.groupMatches(t, S)
    while (L.status(t, ms) !== 'done') {
      if (L.status(t, ms) === 'draw') ms = [...ms, ...L.bracketMatches(t, L.koPositions(t, ms), S, ms.length)]
      const m = ms.find((x) => x.winner === null && x.players.every(Boolean))!
      ms = L.propagate(ms.map((x) => (x === m ? win(x, low(x), 0) : x)))
    }
    return { ms, pts: L.pointsEarned(ms), first: L.placements(t, ms)[0].id }
  }
  it('przykłady klubowe', () => {
    const v = (n: number, k: number) => L.groupValue(n / k, k, 2)
    expect([v(16, 4), v(12, 4), v(12, 2), v(10, 2)]).toEqual([5, 7.5, 4, 5])
    expect(v(8, 2)).toBeCloseTo(20 / 3)
  })
  it('zwycięzca bez straty partii ma zawsze 30 pkt, przy każdej liczbie graczy i grup', () => {
    for (let n = L.MIN_PLAYERS; n <= L.MAX_PLAYERS; n++) for (const k of L.canPickGroups(n) ? [2, 4] : [2]) {
      const p = pad(n), t = T({ groups: Array.from({ length: k }, (_, g) => p.filter((_, i) => i % k === g)) })
      const x = best(t)
      expect(x.first).toBe('a')
      expect(x.pts.get('a')!.match).toBeCloseTo(30)
      expect(x.ms.filter((m) => m.stage !== 'group').every((m) => Math.max(...L.matchPoints(m)) === 5)).toBe(true)
    }
  })
  it('nierówne grupy: w mniejszej mecz jest za więcej', () => {
    const t = T({ groups: [['a', 'b', 'c', 'd'], ['e', 'f', 'g'], ['h', 'i', 'j', 'k'], ['l', 'm', 'n', 'o']] })
    expect([0, 1].map((g) => L.valueOf(t, g))).toEqual([5, 7.5])
  })
  it('podział punktów skaluje się z wartością meczu', () => {
    const m = L.newMatch({ seasonId: 's', game: '8-ball', raceTo: 3, limitMin: 0, stage: 'group', players: ['a', 'b'], value: 4 }, S)
    expect(L.matchPoints(L.act.manual(m, [3, 1], 1))).toEqual([3.5, 0.5])
    expect(L.matchPoints(L.act.manual(m, [2, 0], 1))).toEqual([3, 0]) // na czas
    expect(L.matchPoints(L.act.manual(m, [1, 1], 1))).toEqual([2, 2])
    expect(L.matchPoints(L.act.walkover(m, 1, 1))).toEqual([0, 4])
  })
})

describe('losowanie i dwie tury', () => {
  const low = (m: Match) => (m.players[0]! < m.players[1]! ? 0 : 1) as Side
  it('każdy ma równą szansę na każdą grupę', () => {
    const n = 8000, hits = Array.from({ length: 16 }, () => [0, 0, 0, 0])
    for (let i = 0; i < n; i++) L.drawGroups(ids(16), 4).forEach((g, k) => g.forEach((id) => hits[Number(id.slice(1))][k]++))
    for (const h of hits.flat()) expect(Math.abs(h / n - 0.25)).toBeLessThan(0.03) // ponad 6 odchyleń standardowych
  })
  const pairKey = (m: Match) => [...m.players].sort().join()
  const waved = (n: number, first: number, k = L.groupCount(n)) => {
    const late = ids(n).slice(first)
    return T({ tables: 4, groups: L.drawWaves(ids(n), late, k), late, second: late, raceSmall: 5, limitSmall: 80 })
  }
  it('8 osób z 18:00 i 8 z 19:00: pełne grupy od razu, po 2 osoby z każdej tury, a do 19:00 grają tylko obecni', () => {
    const t = waved(16, 8), late = t.late!
    expect(t.groups.map((g) => [g.length, g.filter((x) => late.includes(x)).length])).toEqual([[4, 2], [4, 2], [4, 2], [4, 2]])
    let ms = L.groupMatches(t, S)
    expect(ms.length).toBe(24)
    expect(ms.every((m) => m.value === 5 && m.raceTo === 3 && m.limitMin === 45)).toBe(true)
    const first = L.nextUp(t, ms)
    expect(first.map((x) => x.table)).toEqual([1, 2, 3, 4])
    expect(first.every((x) => !x.m.players.some((p) => late.includes(p!)))).toBe(true)
    ms = ms.map((m) => (first.some((x) => x.m === m) ? win(m, low(m)) : m))
    expect(L.nextUp(t, ms)).toEqual([]) // obecni rozegrali swoje, reszta czeka
    // przyszli: zaczynają od meczów między sobą
    const now = L.nextUp({ ...t, late: undefined }, ms)
    expect(now.length).toBe(4)
    expect(now.every((x) => x.m.players.every((p) => late.includes(p!)))).toBe(true)
  })
  it('grupy 3-osobowe grają dłużej, większe bez zmian', () => {
    const t = waved(14, 14), ms = L.groupMatches(t, S)
    for (const m of ms) expect([m.raceTo, m.limitMin]).toEqual(t.groups[m.group].length === 3 ? [5, 80] : [3, 45])
    expect(new Set(ms.map((m) => m.raceTo)).size).toBe(2)
    expect(L.groupMatches({ ...t, raceSmall: undefined, limitSmall: undefined }, S).every((m) => m.raceTo === 3 && m.limitMin === 45)).toBe(true)
  })
  it('nieobecni z 19:00 i dodane osoby: równe grupy, komplet par, 30 pkt, rozegrane mecze bez zmian', () => {
    for (let n = 6; n <= 20; n++) for (let first = 1; first < n; first++) for (const gone of [0, 1, 2]) for (const extra of [0, 1]) {
      const t = waved(n, first), k = t.groups.length, out = t.late!.slice(0, gone), add = extra ? ['nowy'] : []
      const total = n - out.length + extra
      if (total < 2 * k || total > 20) continue
      const start = L.groupMatches(t, S), up = L.nextUp(t, start).map((x) => x.m)
      const ms = start.map((m) => (up.includes(m) ? win(m, low(m)) : m))
      const g = L.regroup(t, ms, out, add), x = L.recompose(t, ms, L.drawInto(g.groups, g.pool), S)
      const sizes = x.t.groups.map((y) => y.length)
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)
      expect([...x.t.groups.flat()].sort()).toEqual([...ids(n).filter((id) => !out.includes(id)), ...add].sort())
      expect(x.ms.some((m) => m.players.some((p) => out.includes(p!)))).toBe(false)
      for (const m of ms) if (m.winner !== null) expect(x.ms.find((y) => y.id === m.id)).toEqual({ ...m, value: x.ms.find((y) => y.group === m.group)!.value })
      x.t.groups.forEach((y, i) => {
        const gm = x.ms.filter((m) => m.group === i)
        expect(gm.length).toBe((y.length * (y.length - 1)) / 2)
        expect(new Set(gm.map(pairKey)).size).toBe(gm.length)
        expect(gm[0].value! * (y.length - 1) + 5 * (k === 4 ? 3 : 2)).toBeCloseTo(30)
        expect(new Set(gm.map((m) => `${m.value} ${m.raceTo} ${m.limitMin}`)).size).toBe(1)
      })
      expect(new Set(x.ms.map((m) => m.order)).size).toBe(x.ms.length)
    }
  })
  it('losy na sali: grupa zamyka się, gdy jest pełna', () => {
    expect(L.canPlace([2, 1, 2, 2], 0, 8)).toBe(false)
    expect(L.canPlace([2, 1, 2, 2], 1, 8)).toBe(true)
    expect(L.canPlace([3, 3, 3, 3], 2, 13)).toBe(true)
    expect(L.canPlace([4, 3, 3, 2], 2, 13)).toBe(false)
  })
})

describe('rezygnacja', () => {
  const low = (m: Match) => (m.players[0]! < m.players[1]! ? 0 : 1) as Side
  const t = T({ groups: ['a', 'b', 'c', 'd'].map((g) => [1, 2, 3, 4].map((i) => g + i)) })
  const quits = (ms: Match[]) => ms.filter((m) => m.quit)
  it('w grupie: rozegrane mecze zostają, reszta to walkowery, a do drabinki wchodzi następny', () => {
    let n = 0
    const start = L.groupMatches(t, S).map((m) => (m.players.includes('a1') && n++ === 0 ? win(m, low(m)) : m))
    const x = L.withdraw(t, start, 'a1', 5)
    expect(quits(x.ms).length).toBe(2)
    expect(quits(x.ms).every((m) => L.loserOf(m) === 'a1' && m.walkover && L.matchPoints(m).includes(5))).toBe(true)
    const done = playAll(x.ms, low)
    expect(L.koPositions(x.t, done).slice(0, 6)).toEqual(['a2', 'b2', 'c1', 'd2', 'b1', 'a3'])
    const back = L.unwithdraw(x.t, x.ms, 'a1', 6)!
    expect(back.t.withdrawn).toEqual([])
    expect(back.ms).toEqual(start)
  })
  it('w drabince: rywal przechodzi dalej, także gdy pozna się go później', () => {
    const g = playAll(L.groupMatches(t, S), low)
    let ms = [...g, ...L.bracketMatches(t, L.koPositions(t, g), S, g.length)]
    const qf = ms.find((m) => m.stage === 'ko' && m.players.includes('a1'))!
    ms = L.propagate(ms.map((m) => (m === qf ? win(m, 0) : m))) // a1 czeka na rywala w półfinale
    const x = L.withdraw(t, ms, 'a1', 5)
    expect(quits(x.ms).length).toBe(0)
    const c = x.ms.find((m) => m.stage === 'ko' && m.players.includes('c1'))!
    const y = L.settle(x.t, x.ms.map((m) => (m === c ? win(m, 0) : m)), 6)
    const final = y.find((m) => m.stage === 'ko' && m.round === 2)!
    expect(final.players[0]).toBe('c1')
    // przegrany półfinału, który zrezygnował, oddaje też mecz o 3. miejsce
    let z = y
    while (L.status(x.t, z) !== 'done') { const m = z.find((q) => q.winner === null && q.players.every(Boolean))!; z = L.settle(x.t, z.map((q) => (q === m ? win(q, 0) : q)), 7) }
    expect(L.placements(x.t, z).find((p) => p.id === 'a1')!.place).toBe(4)
    expect(L.unwithdraw(x.t, z, 'a1', 8)).toBeNull()
  })
  it('każdy może zrezygnować w każdej chwili, a turniej da się dokończyć', () => {
    for (let k = 0; k < 40; k++) {
      let x = { t, ms: L.groupMatches(t, S) }, i = 0
      while (L.status(x.t, x.ms) !== 'done') {
        expect(i++).toBeLessThan(200)
        const can = L.canWithdraw(x.t, x.ms)
        if ((i * 7 + k) % 23 === 0 && (x.t.withdrawn ?? []).length < 4) x = L.withdraw(x.t, x.ms, can[(i + k) % can.length], i)
        if (L.status(x.t, x.ms) === 'draw') { x.ms = [...x.ms, ...L.bracketMatches(x.t, L.koPositions(x.t, x.ms), S, x.ms.length)]; continue }
        const m = x.ms.find((q) => q.winner === null && q.players.every(Boolean))
        if (m) x.ms = L.settle(x.t, x.ms.map((q) => (q === m ? win(q, ((i + k) % 2) as Side) : q)), i)
      }
      expect(L.placements(x.t, x.ms).map((p) => p.id).sort()).toEqual(t.groups.flat().sort())
    }
  })
  it('remis z osobą, która zrezygnowała, nie wymaga shoot-outu', () => {
    const u = T({ groups: [['a', 'b', 'c']], withdrawn: ['a'] })
    const mk = (a: string, b: string, s: [number, number]) => L.act.manual(L.newMatch({ seasonId: 's', game: '8-ball', raceTo: 3, limitMin: 0, stage: 'group', players: [a, b] }, S), s, 1)
    const ms = [mk('a', 'b', [1, 1]), mk('a', 'c', [3, 0]), mk('b', 'c', [3, 0])]
    expect(L.pendingShootouts(u, ms)).toEqual([])
    expect(L.pendingShootouts({ ...u, withdrawn: [] }, ms).length).toBe(1)
  })
})

describe('bonusy', () => {
  const play = (game: Match['game'], raceTo: number, ws: Side[], tags: Record<number, 'kij' | 'golden' | 'faule'> = {}) => {
    let m = L.act.start(L.newMatch({ seasonId: 's', game, raceTo, limitMin: 0, stage: 'group', players: ['a', 'b'] }, S), 0, 1)
    ws.forEach((w, i) => { m = L.act.frame(m, w, i + 1); if (tags[i]) m = L.act.tag(m, i, tags[i]) })
    return L.act.finish(m, L.outcome(m, 99)!, 99)
  }
  it('stawki zależą od odmiany', () => {
    expect(L.bonusPoints(play('8-ball', 3, [0, 0, 1, 0], { 0: 'kij', 1: 'kij', 2: 'kij' }))).toEqual([4, 2])
    expect(L.bonusPoints(play('9-ball', 4, [0, 0, 1, 0, 0], { 0: 'golden', 1: 'faule', 2: 'golden' }))).toEqual([2, 1])
    expect(L.bonusPoints(play('10-ball', 3, [0, 0, 0], { 0: 'kij', 1: 'faule' }))).toEqual([3, 0])
  })
  it('feniks: tylko od stanu do zera, gdy rywalowi brakowało jednej partii', () => {
    expect(L.phoenix(play('8-ball', 3, [1, 1, 0, 0, 0]))).toBe(0)
    expect(L.phoenix(play('8-ball', 3, [1, 0, 1, 0, 0]))).toBeNull() // z 1:2, nie do zera
    expect(L.phoenix(play('8-ball', 3, [0, 1, 0, 1, 0]))).toBeNull() // zwycięzca nie był o krok od porażki, przegrywając
    expect(L.phoenix(play('8-ball', 3, [0, 0, 1, 1, 0]))).toBeNull()
    expect(L.phoenix(play('9-ball', 4, [1, 1, 0, 0, 0, 0]))).toBeNull() // rywal miał tylko 2 z 4
    expect(L.phoenix(play('9-ball', 4, [1, 1, 0, 1, 0, 0, 0]))).toBeNull() // z 1:3
    expect(L.phoenix(play('9-ball', 4, [0, 0, 0, 1, 1, 1, 1]))).toBe(1)
    expect(L.bonusPoints(play('9-ball', 4, [0, 0, 0, 1, 1, 1, 1]))).toEqual([0, 3])
  })
  it('wynik wpisany ręcznie: bonusy i feniks dopisane; zmiana wyniku i walkower je kasują', () => {
    const m = { ...L.act.manual(play('8-ball', 3, [0, 0, 0]), [3, 2], 1), extra: { kij: [1, 0] as [number, number] }, extraPhoenix: true }
    expect(L.bonusPoints(m)).toEqual([5, 0])
    expect(L.bonusPoints(L.act.manual(m, [3, 0], 1))).toEqual([0, 0])
    expect(L.bonusPoints(L.act.walkover(m, 0, 1))).toEqual([0, 0])
  })
  it('cofnięcie partii i ponowne dotknięcie usuwają bonus', () => {
    let m = L.act.tag(L.act.frame(L.act.start(L.newMatch({ seasonId: 's', game: '8-ball', raceTo: 3, limitMin: 0, stage: 'group', players: ['a', 'b'] }, S), 0, 1), 0, 1), 0, 'kij')
    expect(L.bonusCount(m, 'kij', 0)).toBe(1)
    expect(L.bonusCount(L.act.tag(m, 0, 'kij'), 'kij', 0)).toBe(0)
    m = L.act.undo(m)
    expect(L.bonusCount(m, 'kij', 0)).toBe(0)
  })
  it('bonus wchodzi do rankingów, a nie do tabeli grupy', () => {
    const t = T({ groups: [['a', 'b']], format: 'groups' })
    const m = { ...play('8-ball', 3, [1, 1, 0, 0, 0], { 0: 'kij' }), tournamentId: 't' }
    expect(L.standings(t, [m], 0).map((r) => r.pts)).toEqual([4, 1])
    const d = { tournaments: { t }, matches: { [m.id]: m }, settings: S } as unknown as Data
    for (const g of [undefined, '8-ball'] as const)
      expect(L.ranking(d, 's', g).map((r) => [r.id, r.points, r.bonus])).toEqual([['a', 7, 3], ['b', 3, 2]])
    expect(L.playerStats([m]).get('a')).toMatchObject({ phoenix: 1, kij: 0 })
  })
})

describe('sezon', () => {
  it('cztery rankingi: każda odmiana osobno i wspólny jako suma', () => {
    const low = (m: Match) => (m.players[0]! < m.players[1]! ? 0 : 1) as Side // każdy mecz 3:1
    const g = [ids(4), ids(8).slice(4)]
    const t8 = T({ id: 't8', raceKo: 3, groups: g }), t9 = T({ id: 't9', game: '9-ball', raceKo: 3, groups: g })
    const fr = L.newMatch({ seasonId: 's', game: '8-ball', raceTo: 3, limitMin: 0, stage: 'friendly', players: ['p0', 'p1'] }, S)
    const ms = [...full(t8, low), ...full(t9, (m) => (1 - low(m)) as Side), win(fr, 0)]
    const d = { tournaments: { t8, t9 }, matches: Object.fromEntries(ms.map((m) => [m.id, m])), settings: S } as unknown as Data
    const [all, r8, r9, r10] = [undefined, '8-ball', '9-ball', '10-ball'].map((x) => L.ranking(d, 's', x as never))
    expect(r8[0]).toMatchObject({ id: 'p0', points: 30 * 0.875, tournaments: 1, titles: 1 })
    expect(r9[0]).toMatchObject({ id: 'p7', titles: 1 })
    expect(r10).toEqual([])
    // na turniej 2 grupy: 4 osoby wychodzą (puchar), 2 grają w finale, 1 wygrywa
    const sum = (k: 'cups' | 'finals' | 'titles') => r8.reduce((a, x) => a + x[k], 0)
    expect([sum('cups'), sum('finals'), sum('titles')]).toEqual([4, 2, 1])
    expect(r8[0]).toMatchObject({ cups: 1, finals: 1 })
    expect(all.reduce((a, x) => a + x.cups, 0)).toBe(8)
    const of = (r: L.RankRow[], id: string) => r.find((x) => x.id === id)?.points ?? 0
    for (const id of ids(8)) expect(of(all, id)).toBeCloseTo(of(r8, id) + of(r9, id))
    expect(all.reduce((a, x) => a + x.points, 0)).toBeCloseTo(2 * (12 * 20 / 3 + 3 * 5)) // mecz o 3. miejsce się nie liczy
    expect(ms.filter((m) => m.stage === 'ko' || m.stage === 'third').every((m) => m.limitMin === 0)).toBe(true)
    expect(ms.filter((m) => m.stage === 'group').every((m) => m.limitMin === 45)).toBe(true)
  })
  it('walkower: mecz tak, partie nie; wolny los wcale', () => {
    const m = L.newMatch({ seasonId: 's', game: '8-ball', raceTo: 5, limitMin: 0, stage: 'friendly', players: ['a', 'b'] }, S)
    const st = L.playerStats([L.act.walkover(m, 0, 1), { ...m, players: ['a', null], bye: true, winner: 0 }]).get('a')!
    expect(st).toMatchObject({ played: 1, won: 1, ff: 0 })
  })
})
