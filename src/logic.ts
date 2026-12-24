// Czysta logika turnieju: bez React i bez zapisu danych.
import { BONUSES, PHOENIX } from './types'
import type { Bonus, Data, Game, Id, Match, PastRow, Result, Settings, Side, Stage, Tournament } from './types'

export const uid = (): Id => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

/** Liczba losowa z generatora kryptograficznego, 0 ≤ x < 1. */
export const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

export function shuffle<T>(xs: readonly T[], rnd: () => number = random): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// ---------- Grupy ----------

export const MIN_PLAYERS = 6
export const MAX_PLAYERS = 20

/** Od 12 do 16 osób można wybrać 4 albo 2 grupy (standardowo 4). Poniżej zawsze 2, powyżej zawsze 4. */
export const canPickGroups = (n: number) => n >= 12 && n <= 16
export const groupCount = (n: number) => (n >= 12 ? 4 : 2)

export const KO_VALUE = 5
export const MAX_POINTS = 30
/**
 * Za ile punktów jest mecz w grupie danej wielkości. Zwycięzca turnieju może zdobyć 30 pkt (bez bonusów):
 * po 5 za każdą rundę drabinki, a reszta dzieli się po równo na jego mecze w grupie.
 */
export const groupValue = (size: number, groups: number, advance: number) =>
  (MAX_POINTS - KO_VALUE * Math.ceil(Math.log2(groups * advance))) / (size - 1)

/** Dolosowuje graczy do grup tak, żeby grupy były równe (różnica najwyżej 1). Obecni zostają na miejscach. */
export function drawInto(groups: Id[][], ids: Id[], rnd?: () => number): Id[][] {
  const out = groups.map((g) => [...g])
  for (const id of shuffle(ids, rnd)) {
    const min = Math.min(...out.map((g) => g.length))
    shuffle(out.filter((g) => g.length === min), rnd)[0].push(id)
  }
  return out
}
/** Losuje pełne grupy z obu tur. Każda tura dzieli się po równo, żeby o 18:00 w każdej grupie miał kto grać. */
export const drawWaves = (ids: Id[], late: Id[], count: number, rnd?: () => number): Id[][] =>
  drawInto(drawGroups(ids.filter((id) => !late.includes(id)), count, rnd), ids.filter((id) => late.includes(id)), rnd)
export const drawGroups = (ids: Id[], count: number, rnd?: () => number): Id[][] =>
  drawInto(Array.from({ length: count }, () => []), ids, rnd)

/** Czy do grupy g można dołożyć osobę, żeby przy total graczach grupy wyszły równe. */
export function canPlace(sizes: number[], g: number, total: number): boolean {
  const low = Math.floor(total / sizes.length), extra = total % sizes.length
  if (sizes[g] < low) return true
  return sizes[g] === low && sizes.filter((n) => n > low).length < extra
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
  tournamentId: t.id, seasonId: t.seasonId, game: t.game, limitMin: 0, stage, raceTo: t.raceKo,
})

/** Do ilu i ile minut gra grupa danej wielkości. */
export const groupRules = (t: Pick<Tournament, 'raceGroup' | 'limitMin' | 'raceSmall' | 'limitSmall'>, size: number) =>
  size <= 3 ? { raceTo: t.raceSmall ?? t.raceGroup, limitMin: t.limitSmall ?? t.limitMin } : { raceTo: t.raceGroup, limitMin: t.limitMin }

export const valueOf = (t: Tournament, g: number) =>
  t.format === 'groups+ko' ? groupValue(t.groups[g].length, t.groups.length, t.advance) : KO_VALUE

const isLate = (t: Tournament, id: Id | null) => !!id && !!t.late?.includes(id)

/** Kolejki grupy. Przy dwóch turach najpierw te, w których obecni grają ze sobą, a spóźnieni ze sobą. */
function groupRounds(t: Tournament, ids: Id[]): [Id, Id][][] {
  const here = (p: [Id, Id]) => Number(!p.some((id) => isLate(t, id)))
  const count = (r: [Id, Id][]) => r.reduce((a, p) => a + here(p), 0)
  return roundRobin(ids).map((r) => [...r].sort((a, b) => here(b) - here(a))).sort((a, b) => count(b) - count(a))
}

export function groupMatches(t: Tournament, s: Settings): Match[] {
  const byGroup = t.groups.map((ids) => groupRounds(t, ids))
  const out: Match[] = []
  for (let r = 0; r < Math.max(...byGroup.map((g) => g.length)); r++)
    byGroup.forEach((rounds, g) => rounds[r]?.forEach((pair, slot) =>
      out.push(newMatch({ ...base(t, 'group'), ...groupRules(t, t.groups[g].length), group: g, round: r, slot, order: out.length, players: [...pair], value: valueOf(t, g) }, s))))
  return out
}

export const winnerOf = (m: Match): Id | null => (typeof m.winner === 'number' ? m.players[m.winner] : null)
export const loserOf = (m: Match): Id | null => (typeof m.winner === 'number' ? m.players[1 - m.winner] : null)
/** Do rankingu liczą się grupy i drabinka; mecz o 3. miejsce i towarzyskie nie. */
export const isRanked = (m: Match) => m.stage === 'group' || m.stage === 'ko'
export const allowsDraw = (m: Match) => m.stage === 'group' || m.stage === 'friendly'

/**
 * Punkty za mecz: połowa wartości za wygraną (ćwierć, gdy skończył ją czas), a druga połowa do podziału
 * proporcjonalnie do wygranych partii. Remis: po połowie. Walkower: wszystko i 0.
 * Mecz za 5 pkt daje więc 2,5 (1,25) i 2,5 do podziału.
 */
export function matchPoints(m: Match): [number, number] {
  if (m.winner === null || m.bye) return [0, 0]
  const half = (m.value ?? KO_VALUE) / 2
  if (m.winner === 'draw') return [half, half]
  const total = m.score[0] + m.score[1]
  if (m.walkover && !total) return [0, 0] // zrezygnowali obaj
  const bonus = Math.max(...m.score) >= m.raceTo ? half : half / 2
  return ([0, 1] as Side[]).map((s) => (m.winner === s ? bonus : 0) + (total ? (half * m.score[s]) / total : 0)) as [number, number]
}

/** Czy znamy przebieg wszystkich partii (a nie tylko wynik wpisany ręcznie). */
export const fullRecord = (m: Match) => m.frames.length === m.score[0] + m.score[1]

/** Feniks z przebiegu partii: s przegrywał do zera, rywalowi brakowało jednej partii (0:2 do 3, 0:3 do 4), a s wygrał. */
function cameBack(m: Match, s: Side): boolean {
  if (m.score[s] < m.raceTo) return false
  const c: [number, number] = [...m.score]
  for (const f of m.frames) c[f.w]--
  for (const f of m.frames) {
    if (m.raceTo > 1 && c[1 - s] === m.raceTo - 1 && c[s] === 0) return true
    c[f.w]++
  }
  return false
}
/** Kto (jeśli ktokolwiek) wygrał jako feniks. */
export function phoenix(m: Match): Side | null {
  if (m.walkover || m.bye) return null
  for (const s of [0, 1] as Side[])
    if (cameBack(m, s) || (m.extraPhoenix && m.winner === s && phoenixPossible(m))) return s
  return null
}
/** Przy samym wyniku feniks jest możliwy tylko, gdy przegranemu brakowało jednej partii. */
export const phoenixPossible = (m: Match) =>
  m.raceTo > 1 && Math.max(...m.score) === m.raceTo && Math.min(...m.score) === m.raceTo - 1

export const bonusCount = (m: Match, kind: Bonus, s: Side) =>
  m.walkover ? 0 : m.frames.filter((f) => f.w === s && f.bonus === kind).length + (m.extra?.[kind]?.[s] ?? 0)

/** Punkty bonusowe: tylko do rankingu, nigdy do tabeli grupy. */
export function bonusPoints(m: Match): [number, number] {
  if (m.winner === null || m.bye) return [0, 0]
  const ph = phoenix(m)
  return ([0, 1] as Side[]).map((s) =>
    BONUSES[m.game].reduce((a, b) => a + b.pts * bonusCount(m, b.kind, s), ph === s ? PHOENIX : 0)) as [number, number]
}

/** Porównanie sum punktów bez błędów zaokrągleń. */
const byPoints = (a: number, b: number) => (Math.abs(a - b) < 1e-6 ? 0 : b - a)

const samePair = (m: Match, p: [Id, Id]) => m.players.includes(p[0]) && m.players.includes(p[1])
const touched = (m: Match) => m.startedAt !== null || m.winner !== null

/** Kto jeszcze nie przyszedł i nie zaczął żadnego meczu, więc może wypaść ze składu. */
export const canDrop = (t: Tournament, ms: Match[], id: Id) => isLate(t, id) && !ms.some((m) => touched(m) && m.players.includes(id))

/**
 * Zmiana składu przed drugą turą: out nie przyjdą, add doszli. Zwraca grupy bez nieobecnych i osoby do dolosowania.
 * Gdy grupy przestają być równe, do ponownego losowania trafia też ktoś z 19:00, kto jeszcze nie grał.
 */
export function regroup(t: Tournament, ms: Match[], out: Id[], add: Id[], rnd?: () => number): { groups: Id[][]; pool: Id[] } {
  const groups = t.groups.map((g) => g.filter((id) => !out.includes(id))), pool = [...add]
  const total = groups.flat().length + pool.length, low = Math.floor(total / groups.length), extra = total % groups.length
  for (;;) {
    const over = groups.filter((g) => g.length > low)
    if (over.length <= extra && over.every((g) => g.length === low + 1)) break
    const max = Math.max(...groups.map((g) => g.length))
    const options = over.filter((g) => g.length === max).flatMap((g) => g.filter((id) => canDrop(t, ms, id)))
    if (!options.length) break
    const id = shuffle(options, rnd)[0], g = groups.find((x) => x.includes(id))!
    g.splice(g.indexOf(id), 1)
    pool.push(id)
  }
  return { groups, pool }
}

/**
 * Nowy skład grup: zostają mecze par, które nadal są w grupie, a brakujące pary dostają nowe.
 * Dystans i limit zmieniają się razem z wielkością grupy tylko wtedy, gdy grupa jeszcze nie zaczęła.
 */
export function recompose(t: Tournament, ms: Match[], groups: Id[][], s: Settings): { t: Tournament; ms: Match[] } {
  const all = groups.flat(), late = t.late?.filter((id) => all.includes(id))
  const next: Tournament = { ...t, groups, late: late?.length ? late : undefined, second: t.second?.filter((id) => all.includes(id)) }
  const rules = groups.map((ids, g) => {
    const m = ms.find((x) => x.stage === 'group' && x.group === g && touched(x))
    return m ? { raceTo: m.raceTo, limitMin: m.limitMin } : groupRules(next, ids.length)
  })
  const kept = ms.filter((m) => m.stage !== 'group' || m.players.every((p) => groups[m.group].includes(p!)))
    .map((m) => (m.stage !== 'group' ? m : { ...m, value: valueOf(next, m.group), ...(touched(m) ? {} : rules[m.group]) }))
  const byGroup = groups.map((ids, g) => groupRounds(next, ids).map((r) => r.filter((p) => !kept.some((m) => m.stage === 'group' && m.group === g && samePair(m, p)))).filter((r) => r.length))
  const added: Match[] = []
  const from = Math.max(-1, ...ms.map((m) => m.order)) + 1, round0 = Math.max(-1, ...ms.map((m) => m.round)) + 1
  for (let r = 0; r < Math.max(...byGroup.map((x) => x.length)); r++)
    byGroup.forEach((rounds, g) => rounds[r]?.forEach((pair, slot) =>
      added.push(newMatch({ ...base(next, 'group'), ...rules[g], group: g, round: round0 + r, slot, order: from + added.length, players: [...pair], value: valueOf(next, g) }, s))))
  return { t: next, ms: [...kept, ...added] }
}

export interface Row { id: Id; pts: number; played: number; won: number; drawn: number; lost: number; ff: number; fa: number }

function groupRows(ids: Id[], matches: Match[]): Row[] {
  const rows = new Map(ids.map((id) => [id, { id, pts: 0, played: 0, won: 0, drawn: 0, lost: 0, ff: 0, fa: 0 } as Row]))
  for (const m of matches) {
    if (m.winner === null || m.bye) continue
    for (const s of [0, 1] as Side[]) {
      const r = rows.get(m.players[s]!)
      if (!r) continue
      r.played++
      r.pts += matchPoints(m)[s]
      if (m.winner === s) r.won++
      else if (m.winner === 'draw') r.drawn++
      else r.lost++
      r.ff += m.score[s]
      r.fa += m.score[1 - s]
    }
  }
  return [...rows.values()]
}

const samePlayers = (a: Id[], b: Id[]) => a.length === b.length && a.every((id) => b.includes(id))

/**
 * Tabela: punkty, potem mecze bezpośrednie (punkty z meczów między remisującymi), potem shoot-out.
 * ties: remisy, których nic jeszcze nie rozstrzygnęło; do tego czasu stoją według bilansu partii.
 */
export function groupTable(ids: Id[], matches: Match[], shootouts: Id[][] = []): { rows: Row[]; ties: { ids: Id[]; from: number }[] } {
  const all = groupRows(ids, matches)
  const ties: { ids: Id[]; from: number }[] = []
  const rows: Row[] = []
  /** Dzieli na części o równych punktach, od najlepszej. */
  const split = (rs: Row[], pts: (r: Row) => number): Row[][] => {
    const out: Row[][] = []
    for (const x of [...rs].sort((a, b) => byPoints(pts(a), pts(b))))
      if (out.length && byPoints(pts(out.at(-1)![0]), pts(x)) === 0) out.at(-1)!.push(x)
      else out.push([x])
    return out
  }
  const settle = (tied: Row[]) => {
    if (tied.length === 1) return void rows.push(tied[0])
    const set = tied.map((r) => r.id)
    const direct = new Map(groupRows(set, matches.filter((m) => m.players.every((p) => set.includes(p!)))).map((r) => [r.id, r.pts]))
    const parts = split(tied, (r) => direct.get(r.id)!)
    if (parts.length > 1) return parts.forEach(settle)
    const so = shootouts.find((x) => samePlayers(x, set))
    if (so) return void rows.push(...[...tied].sort((a, b) => so.indexOf(a.id) - so.indexOf(b.id)))
    ties.push({ ids: set, from: rows.length })
    rows.push(...[...tied].sort((a, b) => b.ff - b.fa - (a.ff - a.fa) || b.ff - a.ff || ids.indexOf(a.id) - ids.indexOf(b.id)))
  }
  split(all, (r) => r.pts).forEach(settle)
  return { rows, ties }
}

export const isOut = (t: Tournament, id: Id | null) => !!id && !!t.withdrawn?.includes(id)
const inGroup = (ms: Match[], g: number) => ms.filter((m) => m.stage === 'group' && m.group === g)
export const standings = (t: Tournament, ms: Match[], g: number): Row[] => groupTable(t.groups[g], inGroup(ms, g), t.shootouts).rows

/** Remisy w rozegranych grupach, które decydują o awansie albo o miejscu w drabince. Kto zrezygnował, nie strzela. */
export function pendingShootouts(t: Tournament, ms: Match[]): { group: number; ids: Id[] }[] {
  if (t.format !== 'groups+ko') return []
  return t.groups.flatMap((ids, group) => {
    const gm = inGroup(ms, group)
    if (gm.some((m) => m.winner === null)) return []
    const { rows, ties } = groupTable(ids, gm, t.shootouts), stays = (id: Id) => !isOut(t, id)
    return ties
      .filter((x) => x.ids.filter(stays).length > 1 && rows.slice(0, x.from).filter((y) => stays(y.id)).length < t.advance)
      .map((x) => ({ group, ids: x.ids }))
  })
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
  const tables = t.groups.map((_, i) => standings(t, matches, i).filter((x) => !isOut(t, x.id)))
  const per = (r: Row, v: number) => (r.played ? v / r.played : 0) // grupy mogą być nierówne
  const out: { id: Id; group: number }[] = []
  for (let place = 0; place < t.advance; place++)
    out.push(...tables
      .flatMap((rows, group) => (rows[place] ? [{ r: rows[place], group }] : []))
      .sort((a, b) => byPoints(per(a.r, a.r.pts), per(b.r, b.r.pts)) || per(b.r, b.r.ff - b.r.fa) - per(a.r, a.r.ff - a.r.fa))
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
  const top = t.groups.map((_, i) => standings(t, matches, i).map((r) => r.id).filter((id) => !isOut(t, id)))
  const order = t.groups.length === 4 ? [0, 2, 1, 3] : [0, 1]
  return order.flatMap((g) => [top[g][0] ?? null, top[g ^ 1][1] ?? null])
}

export function bracketMatches(t: Tournament, positions: (Id | null)[], s: Settings, firstOrder: number): Match[] {
  const rounds = Math.log2(positions.length)
  const out: Match[] = []
  let order = firstOrder
  for (let r = 0; r < rounds; r++) {
    const third = r === rounds - 1 && rounds > 1 && t.thirdPlace && positions.filter(Boolean).length >= 4
    if (third) out.push({ ...newMatch({ ...base(t, 'third'), round: r, order: order++ }, s), id: `${t.id}-3` })
    for (let slot = 0; slot < positions.length / 2 ** (r + 1); slot++) {
      // Stałe id: drabinka ułożona naraz na dwóch telefonach to wciąż jedna drabinka.
      const m = { ...newMatch({ ...base(t, 'ko'), round: r, slot, order: order++ }, s), id: `${t.id}-ko-${r}-${slot}` }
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
  const pick = (m: Match, loser = false) => (loser ? loserOf(m) : winnerOf(m))
  for (let r = 1; r <= last; r++)
    for (const m of ko.filter((x) => x.round === r))
      set(cur.get(m.id)!, [pick(at(r - 1, m.slot * 2)), pick(at(r - 1, m.slot * 2 + 1))])
  const third = matches.find((m) => m.stage === 'third')
  if (third) set(third, [pick(at(last - 1, 0), true), pick(at(last - 1, 1), true)])
  return matches.map((m) => cur.get(m.id)!)
}

/** Rozstrzyga walkowerem mecze osób, które zrezygnowały, i prowadzi zwycięzców dalej. */
export function settle(t: Tournament, matches: Match[], now: number): Match[] {
  let ms = propagate(matches)
  for (;;) {
    const m = ms.find((x) => x.winner === null && x.players.every(Boolean) && x.players.some((p) => isOut(t, p)))
    if (!m) return ms
    const out = m.players.map((p) => isOut(t, p)), w = act.walkover(m, out[0] && !out[1] ? 1 : 0, now)
    ms = propagate(ms.map((x) => (x === m ? { ...w, score: out[0] && out[1] ? [0, 0] : w.score, quit: m } : x)))
  }
}

export const withdraw = (t: Tournament, ms: Match[], id: Id, now: number): { t: Tournament; ms: Match[] } => {
  const next = { ...t, withdrawn: [...(t.withdrawn ?? []), id] }
  return { t: next, ms: settle(next, ms, now) }
}

/** Cofa rezygnację. null, gdy na jej skutkach oparto już drabinkę albo kolejny mecz. */
export function unwithdraw(t: Tournament, ms: Match[], id: Id, now: number): { t: Tournament; ms: Match[] } | null {
  const hit = (m: Match) => !!m.quit && m.players.includes(id)
  const hasKo = ms.some((m) => m.stage === 'ko')
  if (hasKo && !ms.some((m) => m.stage !== 'group' && m.players.includes(id))) return null
  if (ms.some((m) => hit(m) && dependents(m, ms).some((x) => m.stage === 'group' || x.startedAt !== null))) return null
  const next = { ...t, withdrawn: (t.withdrawn ?? []).filter((x) => x !== id) }
  return { t: next, ms: settle(next, ms.map((m) => (hit(m) ? m.quit! : m)), now) }
}

/** Kto jeszcze ma o co grać, więc może zrezygnować. */
export function canWithdraw(t: Tournament, ms: Match[]): Id[] {
  const ko = ms.filter((m) => m.stage === 'ko' || m.stage === 'third')
  return t.groups.flat().filter((id) => !isOut(t, id) && (!ko.length || ko.some((m) => m.winner === null && m.players.includes(id))))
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
/** W drabince czas niczego nie kończy. */
export const timeUp = (m: Match, now: number) => allowsDraw(m) && m.limitMin > 0 && elapsed(m, now) >= m.limitMin * 60_000

/** Rozstrzygnięcie: liczba partii, a po czasie prowadzenie albo remis. null = gramy dalej. */
export function outcome(m: Match, now: number): Result | null {
  const [a, b] = m.score
  if (a >= m.raceTo) return 0
  if (b >= m.raceTo) return 1
  if (!timeUp(m, now)) return null
  return a === b ? 'draw' : a > b ? 0 : 1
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
    if (outcome(m, now) !== null) return m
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
  /** Zaznacza albo odznacza bonus przy partii. */
  tag: (m: Match, i: number, bonus: Bonus): Match =>
    ({ ...m, frames: m.frames.map((f, j) => (j === i ? { ...f, bonus: f.bonus === bonus ? undefined : bonus } : f)) }),
  /** Czas meczu kończy się z ostatnią partią, a nie z zatwierdzeniem wyniku. */
  finish: (m: Match, winner: Result, now: number): Match => {
    const p = act.pause(m, now), last = m.frames.at(-1)
    return { ...p, accMs: last && Math.max(...m.score) >= m.raceTo ? last.at : p.accMs, winner, endedAt: now }
  },
  /** Wynik wpisany ręcznie: bez przebiegu partii. */
  manual: (m: Match, score: [number, number], now: number): Match => {
    const same = score[0] === m.score[0] && score[1] === m.score[1]
    return {
      ...act.pause(m, now), score, frames: same && !m.walkover ? m.frames : [], walkover: undefined,
      ...(same ? {} : { extra: undefined, extraPhoenix: undefined }),
      winner: score[0] === score[1] ? 'draw' : score[0] > score[1] ? 0 : 1, startedAt: m.startedAt ?? now, endedAt: m.endedAt ?? now,
    }
  },
  walkover: (m: Match, winner: Side, now: number): Match => ({
    ...act.pause(m, now), score: winner === 0 ? [m.raceTo, 0] : [0, m.raceTo], frames: [], extra: undefined, extraPhoenix: undefined, winner, walkover: true,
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

/** Mecze czekające, w kolejności grania; najpierw te, których gracze są wolni i już przyszli. */
export function queue(t: Tournament, ms: Match[]): { m: Match; ready: boolean }[] {
  const busy = new Set(ms.filter(isLive).flatMap((m) => m.players))
  return ms
    .filter((m) => m.winner === null && !isLive(m))
    .map((m) => ({ m, ready: m.players.every((p) => p && !busy.has(p) && !isLate(t, p)) }))
    .sort((a, b) => Number(b.ready) - Number(a.ready) || a.m.order - b.m.order)
}

/** Stół grupy: A gra na 1, B na 2 itd. null, gdy stołów jest mniej niż grup. */
export const homeTable = (t: Tournament, group: number): number | null => (t.tables >= t.groups.length ? group + 1 : null)

function freeTables(t: Tournament, ms: Match[]): number[] {
  const used = new Set(ms.filter(isLive).map((m) => m.table))
  return Array.from({ length: t.tables }, (_, i) => i + 1).filter((n) => !used.has(n))
}

const isKo = (m: Match) => m.stage === 'ko' || m.stage === 'third'

/** Ćwierćfinały po 4 grupach: A i B grają na stołach 3 i 4, C i D na 1 i 2. Kolejność jak w koPositions. */
const QF_TABLES = [3, 1, 4, 2]

/** Stół, na którym mecz się odbył; przy wyniku wpisanym ręcznie przyjmuje stół grupy. */
function playedOn(t: Tournament, m: Match): number | null {
  if (m.startedAt === null && (m.winner === null || m.walkover)) return null
  return m.table ?? (m.stage === 'group' ? homeTable(t, m.group) : null)
}

/** Jak bardzo stół nie pasuje do meczu drabinki: najpierw ilu graczy już na nim grało, potem ile razy. */
function koCost(t: Tournament, ms: Match[], m: Match, table: number): number {
  if (m.stage === 'ko' && m.round === 0 && t.format === 'groups+ko' && t.groups.length === 4 && t.tables >= 4)
    return table === QF_TABLES[m.slot] ? 0 : 100
  const games = m.players.map((p) => ms.filter((x) => x !== m && playedOn(t, x) === table && x.players.includes(p)).length)
  return games.filter(Boolean).length * 100 + games[0] + games[1]
}

/** Nowe dla obu graczy stoły, na które warto zaczekać: wszystkie są zajęte, a któryś przez poprzednią rundę. */
export function waitsFor(t: Tournament, ms: Match[], m: Match): number[] {
  if (!isKo(m) || m.round === 0 || m.startedAt !== null || m.winner !== null || !m.players.every(Boolean)) return []
  const free = freeTables(t, ms)
  const fresh = Array.from({ length: t.tables }, (_, i) => i + 1).filter((n) => koCost(t, ms, m, n) === 0)
  if (fresh.some((n) => free.includes(n))) return []
  return fresh.filter((n) => ms.some((x) => isLive(x) && x.table === n && isKo(x) && x.round < m.round))
}

/** Rozdziela wolne stoły między mecze drabinki tak, żeby razem pasowały najlepiej. */
function koTables(t: Tournament, ms: Match[], waiting: Match[]): { m: Match; table: number }[] {
  const free = freeTables(t, ms), list = waiting.filter((m) => !waitsFor(t, ms, m).length).slice(0, free.length)
  const options = list.map((m) => free.map((table) => ({ m, table, cost: koCost(t, ms, m, table) }))
    .sort((a, b) => a.cost - b.cost || a.table - b.table).slice(0, list.length))
  let best: { m: Match; table: number }[] = [], low = Infinity
  const go = (i: number, sum: number, taken: { m: Match; table: number }[]) => {
    if (sum >= low) return
    if (i === list.length) { low = sum; best = taken; return }
    for (const { m, table, cost } of options[i])
      if (!taken.some((x) => x.table === table)) go(i + 1, sum + cost, [...taken, { m, table }])
  }
  go(0, 0, [])
  return best
}

/**
 * Kto ma teraz podejść i do którego stołu. Każda grupa gra na swoim stole;
 * gdy nie ma już czekających meczów, jej stół dostaje grupa, której zostało ich najwięcej.
 */
export function nextUp(t: Tournament, ms: Match[]): { m: Match; table: number }[] {
  const out: { m: Match; table: number }[] = []
  const busy = new Set<Id>()
  let waiting = queue(t, ms).filter((x) => x.ready).map((x) => x.m)
  // Drabinka powstaje dopiero po grupach, więc oba rodzaje meczów nie mieszają się w kolejce.
  if (waiting.some(isKo)) return koTables(t, ms, waiting.filter(isKo)).sort((x, y) => x.table - y.table)
  const here = (m: Match) => !m.players.some((p) => isLate(t, p))
  /** Ile meczów grupy czeka jeszcze bez stołu; bez osób, które nie przyszły. */
  const left = (g: number) => ms.filter((m) => m.stage === 'group' && m.group === g && m.winner === null && !isLive(m) && here(m) && !out.some((x) => x.m === m)).length
  const take = (table: number, ok: (m: Match) => boolean) => {
    const m = waiting.find((x) => ok(x) && !x.players.some((p) => busy.has(p!)))
    if (!m) return
    m.players.forEach((p) => busy.add(p!))
    waiting = waiting.filter((x) => x !== m)
    out.push({ m, table })
  }
  const owner = (table: number) => t.groups.findIndex((_, g) => homeTable(t, g) === table
    && ms.some((m) => m.stage === 'group' && m.group === g && m.winner === null && !isLive(m) && here(m)))
  const free = freeTables(t, ms)
  for (const n of free) if (owner(n) >= 0) take(n, (m) => m.stage === 'group' && m.group === owner(n))
  for (const n of free) {
    if (owner(n) >= 0) continue
    waiting.sort((x, y) => (x.stage === 'group' && y.stage === 'group' ? left(y.group) - left(x.group) : 0) || x.order - y.order)
    take(n, () => true)
  }
  return out.sort((x, y) => x.table - y.table)
}

/** Stół dla meczu, który ktoś chce zacząć: podpowiedziany, potem stół grupy, potem dowolny wolny. */
export function tableFor(t: Tournament, ms: Match[], m: Match): number | null {
  const free = freeTables(t, ms), home = m.stage === 'group' ? homeTable(t, m.group) : null
  if (isKo(m)) free.sort((x, y) => koCost(t, ms, m, x) - koCost(t, ms, m, y) || x - y)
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
      const loser = loserOf(m)
      if (m.round === rounds - 1) out.push({ id: winnerOf(m)!, place: 1 })
      if (loser && !(third && m.round === rounds - 2)) out.push({ id: loser, place: 2 ** (rounds - 1 - m.round) + 1 })
    }
    if (third) out.push({ id: winnerOf(third)!, place: 3 }, { id: loserOf(third)!, place: 4 })
  }
  const inKo = new Set(out.map((x) => x.id))
  if (t.format !== 'ko') {
    const tables = t.groups.map((_, i) => standings(t, ms, i).filter((r) => !inKo.has(r.id)))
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

/** Punkty graczy z grup i drabinki, osobno bonusy. */
export function pointsEarned(ms: Match[]): Map<Id, { match: number; bonus: number }> {
  const out = new Map<Id, { match: number; bonus: number }>()
  for (const m of ms) {
    if (m.winner === null || m.bye || !isRanked(m)) continue
    const pts = matchPoints(m), extra = bonusPoints(m)
    for (const s of [0, 1] as Side[]) {
      const x = out.get(m.players[s]!) ?? { match: 0, bonus: 0 }
      out.set(m.players[s]!, { match: x.match + pts[s], bonus: x.bonus + extra[s] })
    }
  }
  return out
}

// ---------- Sezon ----------

export interface RankRow { id: Id; points: number; bonus: number; tournaments: number; titles: number; podiums: number; cups: number; finals: number }
/** Suma punktów z meczów turniejowych, także z turnieju w trakcie. Bez odmiany: ranking wspólny. */
export function ranking(d: Data, seasonId: Id, game?: Game): RankRow[] {
  const rows = new Map<Id, RankRow>()
  const all = Object.values(d.matches)
  for (const t of Object.values(d.tournaments)) {
    if (t.seasonId !== seasonId || (game && t.game !== game)) continue
    const ms = all.filter((m) => m.tournamentId === t.id)
    // Puchar = wyjście z grupy, finał = udział w finale.
    const ko = ms.filter((m) => m.stage === 'ko'), last = Math.max(...ko.map((m) => m.round))
    const place = new Map(placements(t, ms).map((p) => [p.id, p.place]))
    for (const [id, pts] of pointsEarned(ms)) {
      const r = rows.get(id) ?? { id, points: 0, bonus: 0, tournaments: 0, titles: 0, podiums: 0, cups: 0, finals: 0 }
      r.points += pts.match + pts.bonus
      r.bonus += pts.bonus
      r.tournaments++
      if (ko.some((m) => m.players.includes(id))) r.cups++
      if (ko.some((m) => m.round === last && m.players.includes(id))) r.finals++
      if (place.get(id) === 1) r.titles++
      if ((place.get(id) ?? 99) <= 3) r.podiums++
      rows.set(id, r)
    }
  }
  for (const p of d.seasons?.[seasonId]?.past ?? []) {
    if (game && p.game !== game) continue
    const r = rows.get(p.id) ?? { id: p.id, points: 0, bonus: 0, tournaments: 0, titles: 0, podiums: 0, cups: 0, finals: 0 }
    r.points += p.points
    r.bonus += PHOENIX * p.phoenix + (['kij', 'golden', 'faule'] as const).reduce((a, k) => a + p[k] * (BONUSES[p.game].find((b) => b.kind === k)?.pts ?? 0), 0)
    r.cups += p.cups
    r.finals += p.finals
    r.titles += p.titles
    rows.set(p.id, r)
  }
  return [...rows.values()].sort((a, b) => byPoints(a.points, b.points) || b.titles - a.titles || b.podiums - a.podiums)
}

export interface Stat {
  id: Id; played: number; won: number; drawn: number; ff: number; fa: number
  deciders: number; decidersWon: number; streak: number; bestStreak: number
  timeMs: number; timed: number
  kij: number; golden: number; faule: number; phoenix: number
}
/** Statystyki z rozegranych meczów. Walkower liczy się jako mecz, ale nie jako partie. */
export function playerStats(matches: Match[], past: PastRow[] = []): Map<Id, Stat> {
  const out = new Map<Id, Stat>()
  const done = matches.filter((m) => m.winner !== null && !m.bye).sort((a, b) => a.endedAt! - b.endedAt!)
  for (const m of done)
    for (const s of [0, 1] as Side[]) {
      const id = m.players[s]!
      const r = out.get(id) ?? { id, played: 0, won: 0, drawn: 0, ff: 0, fa: 0, deciders: 0, decidersWon: 0, streak: 0, bestStreak: 0, timeMs: 0, timed: 0, kij: 0, golden: 0, faule: 0, phoenix: 0 }
      const won = m.winner === s
      r.played++
      if (won) r.won++
      if (m.winner === 'draw') r.drawn++
      r.streak = won ? r.streak + 1 : 0
      r.bestStreak = Math.max(r.bestStreak, r.streak)
      if (!m.walkover) {
        for (const k of ['kij', 'golden', 'faule'] as const) r[k] += bonusCount(m, k, s)
        if (phoenix(m) === s) r.phoenix++
        r.ff += m.score[s]
        r.fa += m.score[1 - s]
        if (Math.abs(m.score[0] - m.score[1]) === 1) { r.deciders++; if (won) r.decidersWon++ }
        if (m.accMs > 60_000) { r.timeMs += m.accMs; r.timed++ }
      }
      out.set(id, r)
    }
  for (const p of past) {
    const r = out.get(p.id) ?? { id: p.id, played: 0, won: 0, drawn: 0, ff: 0, fa: 0, deciders: 0, decidersWon: 0, streak: 0, bestStreak: 0, timeMs: 0, timed: 0, kij: 0, golden: 0, faule: 0, phoenix: 0 }
    r.played += p.won + p.drawn + p.lost
    for (const k of ['won', 'drawn', 'ff', 'fa', 'kij', 'golden', 'faule', 'phoenix'] as const) r[k] += p[k]
    out.set(p.id, r)
  }
  return out
}
