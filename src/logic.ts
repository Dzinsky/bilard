// Czysta logika turnieju: bez React i bez zapisu danych.
import type { Data, Id, Match, Settings, Side, Stage, Tournament } from './types'

export const uid = (): Id => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

export function shuffle<T>(xs: readonly T[], rnd: () => number = Math.random): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// ---------- Grupy ----------

export const MIN_PLAYERS = 6
export const MAX_PLAYERS = 16

/** Standardowo 4 grupy. Poniżej 12 osób 2, bo grupy byłyby dwuosobowe. */
export const groupCount = (n: number) => (n >= 12 ? 4 : 2)

export function drawGroups(ids: Id[], count: number, rnd?: () => number): Id[][] {
  const groups: Id[][] = Array.from({ length: count }, () => [])
  shuffle(ids, rnd).forEach((id, i) => groups[i % count].push(id))
  return groups
}

/** Każdy z każdym, metodą kołową. Zwraca kolejki par. */
export function roundRobin(ids: Id[]): [Id, Id][][] {
  const ring: (Id | null)[] = ids.length % 2 ? [...ids, null] : [...ids]
  const n = ring.length
  const rounds: [Id, Id][][] = []
  for (let r = 0; r < n - 1; r++) {
    const round: [Id, Id][] = []
    for (let i = 0; i < n / 2; i++) {
      const a = ring[i], b = ring[n - 1 - i]
      if (a && b) round.push((r + i) % 2 ? [b, a] : [a, b])
    }
    rounds.push(round)
    ring.splice(1, 0, ring.pop()!)
  }
  return rounds
}

type NewMatch = Pick<Match, 'seasonId' | 'game' | 'raceTo' | 'limitMin' | 'stage'> & Partial<Match>
export function newMatch(m: NewMatch, s: Pick<Settings, 'shotSec' | 'extSec'>): Match {
  return {
    id: uid(), tournamentId: null, group: 0, round: 0, slot: 0, order: 0,
    players: [null, null], score: [0, 0], table: null, frames: [], breaker: 0,
    accMs: 0, runningSince: null, startedAt: null, endedAt: null, winner: null,
    shot: { on: false, sec: s.shotSec, ext: s.extSec, endsAt: null, leftMs: s.shotSec * 1000, extUsed: [false, false] },
    ...m,
  }
}

const base = (t: Tournament, stage: Stage) => ({
  tournamentId: t.id, seasonId: t.seasonId, game: t.game, limitMin: t.limitMin, stage,
  raceTo: stage === 'group' ? t.raceGroup : t.raceKo,
})

export function groupMatches(t: Tournament, s: Settings): Match[] {
  const byGroup = t.groups.map(roundRobin)
  const out: Match[] = []
  for (let r = 0; r < Math.max(...byGroup.map((g) => g.length)); r++)
    byGroup.forEach((rounds, g) => rounds[r]?.forEach((pair, slot) =>
      out.push(newMatch({ ...base(t, 'group'), group: g, round: r, slot, order: out.length, players: [...pair] }, s))))
  return out
}

export interface Row { id: Id; played: number; won: number; lost: number; ff: number; fa: number }

/** Tabela: wygrane mecze, bilans partii, mecze bezpośrednie, wygrane partie, na końcu kolejność losowania. */
export function standings(ids: Id[], matches: Match[]): Row[] {
  const rows = new Map(ids.map((id) => [id, { id, played: 0, won: 0, lost: 0, ff: 0, fa: 0 } as Row]))
  const done = matches.filter((m) => m.winner !== null && !m.bye)
  for (const m of done)
    for (const s of [0, 1] as Side[]) {
      const r = rows.get(m.players[s]!)
      if (!r) continue
      r.played++
      if (m.winner === s) r.won++
      else r.lost++
      r.ff += m.score[s]
      r.fa += m.score[1 - s]
    }
  const all = [...rows.values()]
  const tied = (a: Row, b: Row) => a.won === b.won && a.ff - a.fa === b.ff - b.fa
  const direct = (r: Row) => {
    const rivals = new Set(all.filter((x) => tied(x, r)).map((x) => x.id))
    return done.filter((m) => m.players[m.winner!] === r.id && rivals.has(m.players[1 - m.winner!]!)).length
  }
  return all.sort((a, b) =>
    b.won - a.won || b.ff - b.fa - (a.ff - a.fa) || direct(b) - direct(a) || b.ff - a.ff || ids.indexOf(a.id) - ids.indexOf(b.id))
}

// ---------- Drabinka ----------

/** Miejsca rozstawionych w drabince: 1 i 2 mogą spotkać się dopiero w finale. */
export function seedOrder(size: number): number[] {
  let o = [0]
  while (o.length < size) o = o.flatMap((s) => [s, o.length * 2 - 1 - s])
  return o
}

/** Awansujący w kolejności rozstawienia: najpierw zwycięzcy grup, potem drudzy itd. */
export function qualifiers(t: Tournament, matches: Match[]): { id: Id; group: number }[] {
  const tables = t.groups.map((g, i) => standings(g, matches.filter((m) => m.stage === 'group' && m.group === i)))
  const per = (r: Row, v: number) => (r.played ? v / r.played : 0) // grupy mogą być nierówne
  const out: { id: Id; group: number }[] = []
  for (let place = 0; place < t.advance; place++)
    out.push(...tables
      .flatMap((rows, group) => (rows[place] ? [{ r: rows[place], group }] : []))
      .sort((a, b) => per(b.r, b.r.won) - per(a.r, a.r.won) || per(b.r, b.r.ff - b.r.fa) - per(a.r, a.r.ff - a.r.fa))
      .map(({ r, group }) => ({ id: r.id, group })))
  return out
}

/** Rozkłada graczy w pierwszej rundzie tak, by osoby z jednej grupy spotkały się możliwie późno. */
export function placeInBracket(q: { id: Id; group: number }[]): (Id | null)[] {
  let size = 2
  while (size < q.length) size *= 2
  const pos: ({ id: Id; group: number } | null)[] = seedOrder(size).map((s) => q[s] ?? null)
  const cost = () => {
    let c = 0
    for (let i = 0; i < size; i++)
      for (let j = i + 1; j < size; j++) {
        const a = pos[i], b = pos[j]
        if (!a || !b || a.group < 0 || a.group !== b.group) continue
        let meet = 0
        while (i >> meet !== j >> meet) meet++
        c += 10 ** (Math.log2(size) - meet)
      }
    return c
  }
  // Zamieniamy tylko niżej rozstawionych, więc wolne losy zostają u najlepszych.
  const low = pos.flatMap((p, i) => (p && q.indexOf(p) >= size / 2 ? [i] : []))
  let best = cost()
  for (let improved = true; improved;) {
    improved = false
    for (const i of low)
      for (const j of low) {
        if (j <= i) continue
        ;[pos[i], pos[j]] = [pos[j], pos[i]]
        const c = cost()
        if (c < best) { best = c; improved = true }
        else [pos[i], pos[j]] = [pos[j], pos[i]]
      }
  }
  return pos.map((p) => p?.id ?? null)
}

/** Pierwsza runda na krzyż: A1–B2, C1–D2 | B1–A2, D1–C2. Osoby z jednej grupy trafiają do różnych połówek. */
export function koPositions(t: Tournament, matches: Match[]): (Id | null)[] {
  if (t.advance !== 2 || ![2, 4].includes(t.groups.length)) return placeInBracket(qualifiers(t, matches))
  const top = t.groups.map((g, i) => standings(g, matches.filter((m) => m.stage === 'group' && m.group === i)).map((r) => r.id))
  const order = t.groups.length === 4 ? [0, 2, 1, 3] : [0, 1]
  return order.flatMap((g) => [top[g][0], top[g ^ 1][1]])
}

export function bracketMatches(t: Tournament, positions: (Id | null)[], s: Settings, firstOrder: number): Match[] {
  const rounds = Math.log2(positions.length)
  const out: Match[] = []
  let order = firstOrder
  for (let r = 0; r < rounds; r++) {
    const third = r === rounds - 1 && rounds > 1 && t.thirdPlace && positions.filter(Boolean).length >= 4
    if (third) out.push(newMatch({ ...base(t, 'third'), round: r, order: order++ }, s))
    for (let slot = 0; slot < positions.length / 2 ** (r + 1); slot++) {
      const m = newMatch({ ...base(t, 'ko'), round: r, slot, order: order++ }, s)
      if (r === 0) {
        m.players = [positions[slot * 2], positions[slot * 2 + 1]]
        if (!m.players[0] || !m.players[1]) { m.bye = true; m.winner = m.players[0] ? 0 : 1 }
      }
      out.push(m)
    }
  }
  return propagate(out)
}

/** Przenosi zwycięzców dalej w drabince. Można wołać dowolnie wiele razy. */
export function propagate(matches: Match[]): Match[] {
  const ko = matches.filter((m) => m.stage === 'ko')
  if (!ko.length) return matches
  const last = Math.max(...ko.map((m) => m.round))
  const cur = new Map(matches.map((m) => [m.id, m]))
  const at = (r: number, s: number) => cur.get(ko.find((m) => m.round === r && m.slot === s)!.id)!
  const set = (m: Match, players: Match['players']) => {
    if (m.players[0] !== players[0] || m.players[1] !== players[1]) cur.set(m.id, { ...m, players })
  }
  const pick = (m: Match, loser = false) => (m.winner === null ? null : m.players[loser ? 1 - m.winner : m.winner])
  for (let r = 1; r <= last; r++)
    for (const m of ko.filter((x) => x.round === r))
      set(cur.get(m.id)!, [pick(at(r - 1, m.slot * 2)), pick(at(r - 1, m.slot * 2 + 1))])
  const third = matches.find((m) => m.stage === 'third')
  if (third) set(third, [pick(at(last - 1, 0), true), pick(at(last - 1, 1), true)])
  return matches.map((m) => cur.get(m.id)!)
}

/** Mecze, do których trafiają gracze z tego meczu. */
export function dependents(m: Match, all: Match[]): Match[] {
  if (m.stage === 'group') return all.filter((x) => x.tournamentId === m.tournamentId && (x.stage === 'ko' || x.stage === 'third'))
  if (m.stage !== 'ko') return []
  const ko = all.filter((x) => x.tournamentId === m.tournamentId)
  const next = ko.filter((x) => x.stage === 'ko' && x.round === m.round + 1 && x.slot === m.slot >> 1)
  const isFinal = next[0] && !ko.some((x) => x.stage === 'ko' && x.round === m.round + 2)
  return isFinal ? [...next, ...ko.filter((x) => x.stage === 'third')] : next
}

export const roundName = (round: number, rounds: number) =>
  ['Finał', 'Półfinał', 'Ćwierćfinał'][rounds - 1 - round] ?? `1/${2 ** (rounds - 1 - round)} finału`

export const groupLetter = (g: number) => String.fromCharCode(65 + g)

export function stageLabel(m: Match, all: Match[]): string {
  if (m.stage === 'friendly') return 'Mecz towarzyski'
  if (m.stage === 'group') return `Grupa ${groupLetter(m.group)}`
  if (m.stage === 'third') return 'O 3. miejsce'
  const ko = all.filter((x) => x.tournamentId === m.tournamentId && x.stage === 'ko')
  return roundName(m.round, Math.max(...ko.map((x) => x.round)) + 1)
}

// ---------- Przebieg meczu ----------

export const elapsed = (m: Match, now: number) => m.accMs + (m.runningSince !== null ? Math.max(0, now - m.runningSince) : 0)
export const timeUp = (m: Match, now: number) => m.limitMin > 0 && elapsed(m, now) >= m.limitMin * 60_000

/** Kto wygrał: przez liczbę partii albo prowadzenie po upływie czasu. null = gramy dalej. */
export function leaderToWin(m: Match, now: number): Side | null {
  const [a, b] = m.score
  if (a >= m.raceTo) return 0
  if (b >= m.raceTo) return 1
  return timeUp(m, now) && a !== b ? (a > b ? 0 : 1) : null
}

export function breakerNow(m: Match, rule: Settings['breakRule']): Side {
  if (!m.frames.length) return m.breaker
  if (rule === 'winner') return m.frames.at(-1)!.w
  return ((m.breaker + m.frames.length) % 2) as Side
}

export const resetShot = (s: Match['shot'], newFrame = false): Match['shot'] =>
  ({ ...s, endsAt: null, leftMs: s.sec * 1000, extUsed: newFrame ? [false, false] : s.extUsed })
export const shotLeft = (s: Match['shot'], now: number) => (s.endsAt !== null ? Math.max(0, s.endsAt - now) : s.leftMs)

export const act = {
  start: (m: Match, now: number, table: number | null): Match => ({ ...m, startedAt: now, runningSince: now, table }),
  pause: (m: Match, now: number): Match => ({
    ...m, accMs: elapsed(m, now), runningSince: null, shot: { ...m.shot, leftMs: shotLeft(m.shot, now), endsAt: null },
  }),
  resume: (m: Match, now: number): Match => ({ ...m, runningSince: now }),
  frame: (m: Match, w: Side, now: number): Match => {
    if (leaderToWin(m, now) !== null) return m
    const score: [number, number] = [...m.score]
    score[w]++
    return { ...m, score, frames: [...m.frames, { w, at: elapsed(m, now) }], shot: resetShot(m.shot, true) }
  },
  undo: (m: Match): Match => {
    const f = m.frames.at(-1)
    if (!f) return m
    const score: [number, number] = [...m.score]
    score[f.w]--
    return { ...m, score, frames: m.frames.slice(0, -1), shot: resetShot(m.shot, true) }
  },
  /** Czas meczu kończy się z ostatnią partią, a nie z zatwierdzeniem wyniku. */
  finish: (m: Match, winner: Side, now: number): Match => {
    const p = act.pause(m, now), last = m.frames.at(-1)
    return { ...p, accMs: last && Math.max(...m.score) >= m.raceTo ? last.at : p.accMs, winner, endedAt: now }
  },
  /** Wynik wpisany ręcznie: bez przebiegu partii. */
  manual: (m: Match, score: [number, number], now: number): Match => {
    const same = score[0] === m.score[0] && score[1] === m.score[1]
    return {
      ...act.pause(m, now), score, frames: same ? m.frames : [], walkover: undefined,
      winner: score[0] > score[1] ? 0 : 1, startedAt: m.startedAt ?? now, endedAt: m.endedAt ?? now,
    }
  },
  walkover: (m: Match, winner: Side, now: number): Match => ({
    ...act.pause(m, now), score: winner === 0 ? [m.raceTo, 0] : [0, m.raceTo], frames: [], winner, walkover: true,
    startedAt: m.startedAt ?? now, endedAt: now,
  }),
  reopen: (m: Match): Match => ({
    ...m, winner: null, endedAt: null, ...(m.walkover ? { score: [0, 0] as [number, number], walkover: undefined } : {}),
  }),
  shotStart: (m: Match, now: number): Match => ({ ...m, shot: { ...m.shot, endsAt: now + m.shot.sec * 1000 } }),
  shotToggle: (m: Match, now: number): Match => ({
    ...m, shot: m.shot.endsAt
      ? { ...m.shot, leftMs: shotLeft(m.shot, now), endsAt: null }
      : { ...m.shot, endsAt: now + (m.shot.leftMs || m.shot.sec * 1000) },
  }),
  shotExtend: (m: Match, side: Side, now: number): Match => {
    if (m.shot.extUsed[side]) return m
    const extUsed: [boolean, boolean] = [...m.shot.extUsed]
    extUsed[side] = true
    const left = shotLeft(m.shot, now) + m.shot.ext * 1000
    return { ...m, shot: { ...m.shot, extUsed, leftMs: left, endsAt: m.shot.endsAt ? now + left : null } }
  },
}

// ---------- Turniej: kolejka i miejsca ----------

export type Status = 'groups' | 'draw' | 'ko' | 'done'
export function status(t: Tournament, ms: Match[]): Status {
  const g = ms.filter((m) => m.stage === 'group'), ko = ms.filter((m) => m.stage === 'ko' || m.stage === 'third')
  if (ko.length) return ko.every((m) => m.winner !== null) ? 'done' : 'ko'
  if (g.some((m) => m.winner === null)) return 'groups'
  return t.format === 'groups' ? 'done' : 'draw'
}

/** Trwa najwyżej jeden turniej: najnowszy, który nie jest skończony. */
export const currentTournament = (d: Data): Tournament | undefined =>
  Object.values(d.tournaments).sort((a, b) => b.createdAt - a.createdAt)
    .find((t) => status(t, Object.values(d.matches).filter((m) => m.tournamentId === t.id)) !== 'done')

export const isLive = (m: Match) => m.startedAt !== null && m.winner === null

/** Mecze czekające, w kolejności grania; najpierw te, których gracze są wolni. */
export function queue(ms: Match[]): { m: Match; ready: boolean }[] {
  const busy = new Set(ms.filter(isLive).flatMap((m) => m.players))
  return ms
    .filter((m) => m.winner === null && !isLive(m))
    .map((m) => ({ m, ready: m.players.every((p) => p && !busy.has(p)) }))
    .sort((a, b) => Number(b.ready) - Number(a.ready) || a.m.order - b.m.order)
}

/** Stół grupy: A gra na 1, B na 2 itd. null, gdy stołów jest mniej niż grup. */
export const homeTable = (t: Tournament, group: number): number | null => (t.tables >= t.groups.length ? group + 1 : null)

function freeTables(t: Tournament, ms: Match[]): number[] {
  const used = new Set(ms.filter(isLive).map((m) => m.table))
  return Array.from({ length: t.tables }, (_, i) => i + 1).filter((n) => !used.has(n))
}

/**
 * Kto ma teraz podejść i do którego stołu. Każda grupa gra na swoim stole;
 * gdy nie ma już czekających meczów, jej stół dostaje grupa, której zostało ich najwięcej.
 */
export function nextUp(t: Tournament, ms: Match[]): { m: Match; table: number }[] {
  const out: { m: Match; table: number }[] = []
  const busy = new Set<Id>()
  let waiting = queue(ms).filter((x) => x.ready).map((x) => x.m)
  const left = (g: number) => ms.filter((m) => m.stage === 'group' && m.group === g && m.winner === null).length
  const take = (table: number, ok: (m: Match) => boolean) => {
    const m = waiting.find((x) => ok(x) && !x.players.some((p) => busy.has(p!)))
    if (!m) return
    m.players.forEach((p) => busy.add(p!))
    waiting = waiting.filter((x) => x !== m)
    out.push({ m, table })
  }
  const owner = (table: number) => t.groups.findIndex((_, g) => homeTable(t, g) === table
    && ms.some((m) => m.stage === 'group' && m.group === g && m.winner === null && !isLive(m)))
  const free = freeTables(t, ms)
  for (const n of free) if (owner(n) >= 0) take(n, (m) => m.stage === 'group' && m.group === owner(n))
  waiting = waiting.sort((x, y) => (x.stage === 'group' && y.stage === 'group' ? left(y.group) - left(x.group) : 0) || x.order - y.order)
  for (const n of free) if (owner(n) < 0) take(n, () => true)
  return out.sort((x, y) => x.table - y.table)
}

/** Stół dla meczu, który ktoś chce zacząć: podpowiedziany, potem stół grupy, potem dowolny wolny. */
export function tableFor(t: Tournament, ms: Match[], m: Match): number | null {
  const free = freeTables(t, ms), home = m.stage === 'group' ? homeTable(t, m.group) : null
  return nextUp(t, ms).find((x) => x.m.id === m.id)?.table ?? (home && free.includes(home) ? home : free[0] ?? null)
}

/** Miejsca po zakończonym turnieju. Remisy dostają to samo miejsce (np. dwa razy 5.). */
export function placements(t: Tournament, ms: Match[]): { id: Id; place: number }[] {
  if (status(t, ms) !== 'done') return []
  const out: { id: Id; place: number }[] = []
  const ko = ms.filter((m) => m.stage === 'ko')
  if (ko.length) {
    const rounds = Math.max(...ko.map((m) => m.round)) + 1
    const third = ms.find((m) => m.stage === 'third')
    for (const m of ko) {
      const loser = m.players[1 - m.winner!]
      if (m.round === rounds - 1) out.push({ id: m.players[m.winner!]!, place: 1 })
      if (loser && !(third && m.round === rounds - 2)) out.push({ id: loser, place: 2 ** (rounds - 1 - m.round) + 1 })
    }
    if (third) out.push({ id: third.players[third.winner!]!, place: 3 }, { id: third.players[1 - third.winner!]!, place: 4 })
  }
  const inKo = new Set(out.map((x) => x.id))
  if (t.format !== 'ko') {
    const tables = t.groups.map((g, i) => standings(g, ms.filter((m) => m.stage === 'group' && m.group === i)).filter((r) => !inKo.has(r.id)))
    // Kto odpadł w grupach: wszyscy z tej samej pozycji w grupie dzielą miejsce.
    let next = out.length + 1
    for (let i = 0; i < Math.max(...tables.map((x) => x.length)); i++) {
      const same = tables.flatMap((x) => (x[i] ? [x[i].id] : []))
      out.push(...same.map((id) => ({ id, place: next })))
      next += same.length
    }
  }
  return out.sort((a, b) => a.place - b.place)
}

export const pointsFor = (place: number, pts: number[]) =>
  pts[place <= 4 ? place - 1 : place <= 8 ? 4 : place <= 16 ? 5 : 6] ?? 0

// ---------- Sezon ----------

export interface RankRow { id: Id; points: number; tournaments: number; titles: number; podiums: number; best: number }
export function ranking(d: Data, seasonId: Id): RankRow[] {
  const rows = new Map<Id, RankRow>()
  const all = Object.values(d.matches)
  for (const t of Object.values(d.tournaments)) {
    if (t.seasonId !== seasonId) continue
    for (const { id, place } of placements(t, all.filter((m) => m.tournamentId === t.id))) {
      const r = rows.get(id) ?? { id, points: 0, tournaments: 0, titles: 0, podiums: 0, best: 999 }
      r.points += pointsFor(place, d.settings.points)
      r.tournaments++
      if (place === 1) r.titles++
      if (place <= 3) r.podiums++
      r.best = Math.min(r.best, place)
      rows.set(id, r)
    }
  }
  return [...rows.values()].sort((a, b) => b.points - a.points || b.titles - a.titles || b.podiums - a.podiums || a.best - b.best)
}

export interface Stat {
  id: Id; played: number; won: number; ff: number; fa: number
  deciders: number; decidersWon: number; streak: number; bestStreak: number
  timeMs: number; timed: number
}
/** Statystyki z rozegranych meczów. Walkower liczy się jako mecz, ale nie jako partie. */
export function playerStats(matches: Match[]): Map<Id, Stat> {
  const out = new Map<Id, Stat>()
  const done = matches.filter((m) => m.winner !== null && !m.bye).sort((a, b) => a.endedAt! - b.endedAt!)
  for (const m of done)
    for (const s of [0, 1] as Side[]) {
      const id = m.players[s]!
      const r = out.get(id) ?? { id, played: 0, won: 0, ff: 0, fa: 0, deciders: 0, decidersWon: 0, streak: 0, bestStreak: 0, timeMs: 0, timed: 0 }
      const won = m.winner === s
      r.played++
      if (won) r.won++
      r.streak = won ? r.streak + 1 : 0
      r.bestStreak = Math.max(r.bestStreak, r.streak)
      if (!m.walkover) {
        r.ff += m.score[s]
        r.fa += m.score[1 - s]
        if (Math.abs(m.score[0] - m.score[1]) === 1) { r.deciders++; if (won) r.decidersWon++ }
        if (m.accMs > 60_000) { r.timeMs += m.accMs; r.timed++ }
      }
      out.set(id, r)
    }
  return out
}
