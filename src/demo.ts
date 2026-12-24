// Przykładowe dane do obejrzenia aplikacji: zmyśleni gracze, turnieje rozegrane prawdziwą logiką.
import { act, bracketMatches, drawGroups, groupMatches, koPositions, newMatch, outcome, pendingShootouts, propagate, uid } from './logic'
import { BONUSES, RACE } from './types'
import type { Data, Match, Side, Tournament } from './types'

const NAMES = ['Adam', 'Bartek', 'Celina', 'Darek', 'Ewa', 'Filip', 'Grażyna', 'Hubert', 'Iza', 'Jacek', 'Kuba', 'Łucja', 'Marek', 'Natalia', 'Olek', 'Paula']

export function demo(d: Data): Data {
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const players = Object.fromEntries(NAMES.map((name) => { const id = uid(); return [id, { id, name }] }))
  const ids = Object.keys(players)
  const skill = new Map(ids.map((id, i) => [id, 0.75 - i * 0.034]))
  const tournaments: Data['tournaments'] = {}
  const matches: Data['matches'] = {}

  const play = (m: Match, at: number): Match => {
    const [a, b] = m.players.map((p) => skill.get(p!)!)
    m = act.start(m, at, 1 + (m.stage === 'group' ? m.group : m.slot))
    let now = at
    const end = at + m.limitMin * 60_000
    while (outcome(m, now) === null) {
      const next = now + (5 + rnd() * 9) * 60_000
      if (m.limitMin && next > end && now < end && outcome(m, end) !== null) { now = end; break }
      now = next
      m = { ...act.frame({ ...m, limitMin: 0 }, (rnd() < a / (a + b) ? 0 : 1) as Side, now), limitMin: m.limitMin }
    }
    m = { ...m, frames: m.frames.map((f) => (rnd() < 0.08 ? { ...f, bonus: BONUSES[m.game][Math.floor(rnd() * BONUSES[m.game].length)].kind } : f)) }
    return act.finish(m, outcome(m, now)!, now)
  }
  const playAll = (ms: Match[], at: number, limit = Infinity) => {
    for (let i = 0; i < limit; i++) {
      const next = ms.find((m) => m.winner === null && m.players[0] && m.players[1])
      if (!next) break
      ms = propagate(ms.map((m) => (m === next ? play(m, at + Math.floor(i / 4) * 45 * 60_000) : m)))
    }
    return ms
  }

  for (let week = 3; week >= 0; week--) {
    const at = Date.now() - week * 7 * 86_400_000 - 2 * 3_600_000
    const date = new Date(at)
    const game = (['8-ball', '9-ball', '10-ball', '9-ball'] as const)[3 - week]
    const t: Tournament = {
      id: uid(), seasonId: d.activeSeason, name: `Turniej ${4 - week}`, createdAt: at,
      date: date.toLocaleDateString('sv'), game,
      format: 'groups+ko', raceGroup: RACE[game], raceKo: RACE[game], limitMin: 45, tables: 4, advance: 2, thirdPlace: false, groups: week === 2 ? drawGroups(ids.slice(0, 12), 2, rnd) : drawGroups(ids, 4, rnd),
    }
    tournaments[t.id] = t
    let ms = playAll(groupMatches(t, d.settings), at, week ? Infinity : 13)
    if (week) t.shootouts = pendingShootouts(t, ms).map((x) => x.ids)
    if (week) ms = playAll([...ms, ...bracketMatches(t, koPositions(t, ms), d.settings, ms.length)], at + 4 * 3_600_000)
    else {
      const live = ms.find((m) => m.winner === null)!
      const started = act.start(live, Date.now() - 14 * 60_000, live.group + 1)
      ms = ms.map((m) => (m === live ? act.frame(started, 0, Date.now() - 6 * 60_000) : m))
    }
    for (const m of ms) matches[m.id] = m
  }
  const f = play(newMatch({ seasonId: d.activeSeason, game: '8-ball', raceTo: 5, limitMin: 0, stage: 'friendly', players: [ids[0], ids[3]] }, d.settings), Date.now() - 3 * 86_400_000)
  matches[f.id] = f
  return { ...d, players, tournaments, matches }
}
