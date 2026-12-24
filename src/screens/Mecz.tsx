import { useEffect, useRef, useState } from 'react'
import { act, allowsDraw, bonusPoints, breakerNow, dependents, elapsed, fullRecord, homeTable, isLive, isRanked, matchPoints, outcome, phoenix, phoenixPossible, shotLeft, stageLabel, tableFor, timeUp } from '../logic'
import { beep, unlockSound } from '../sound'
import { removeMatches, tMatches, updateMatch, useData } from '../store'
import { BONUSES, PHOENIX, type Id, type Match, type Side } from '../types'
import { clock, ConfirmButton, go, Header, minutes, nameOf, points, Sheet, startMatch, Stepper, useNow } from '../ui'

export default function Mecz({ id }: { id: Id }) {
  const d = useData()
  const m = d.matches[id]
  if (!m) return <><Header title="Nie ma takiego meczu" back="" /><main><p>Mógł zostać usunięty.</p></main></>
  return <Board key={id} m={m} />
}

function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null, dead = false
    const get = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen').then((l) => { if (dead) void l.release(); else lock = l }, () => {})
    }
    get()
    document.addEventListener('visibilitychange', get)
    return () => { dead = true; document.removeEventListener('visibilitychange', get); void lock?.release() }
  }, [on])
}

function useSignals(m: Match, now: number, sound: boolean) {
  const prev = useRef<{ shot: number; up: boolean } | null>(null)
  useEffect(() => {
    const shot = m.shot.on && m.shot.endsAt !== null ? Math.ceil(shotLeft(m.shot, now) / 1000) : -1
    const up = timeUp(m, now)
    const p = prev.current
    prev.current = { shot, up }
    if (!p || !sound || !isLive(m)) return
    if (up && !p.up) beep(520, 500, 3)
    if (shot >= 0 && p.shot > shot) {
      if (shot === 0) beep(300, 700)
      else if (shot === 10) beep(880, 150, 2)
      else if (shot <= 5) beep(880, 90)
    }
  }, [m, now, sound])
}

function Board({ m }: { m: Match }) {
  const d = useData()
  const live = isLive(m), done = m.winner !== null
  const now = useNow(200, live && (m.runningSince !== null || m.shot.endsAt !== null))
  const all = m.tournamentId ? tMatches(d, m.tournamentId) : [m]
  const [menu, setMenu] = useState(false)
  const [first, setFirst] = useState<Side | null>(null) // kto rozbija; trzeba wskazać przed startem
  useWakeLock(live)
  useSignals(m, now, d.settings.sound)

  const set = (fn: (m: Match) => Match) => { unlockSound(); updateMatch(m.id, fn) }
  const back = m.tournamentId ? `t/${m.tournamentId}` : ''
  const known = m.players.every(Boolean)
  const names = m.players.map((p) => nameOf(d, p))
  const up = timeUp(m, now), winner = live ? outcome(m, now) : null
  const played = Math.max(...m.score) >= m.raceTo && m.frames.length ? m.frames.at(-1)!.at : elapsed(m, now)
  const breaker = breakerNow(m, d.settings.breakRule)
  const left = m.limitMin * 60_000 - played
  const running = m.runningSince !== null
  const locked = dependents(m, all).some((x) => m.stage === 'group' || x.startedAt !== null)
  const free = m.tournamentId ? tableFor(d.tournaments[m.tournamentId], all, m) : null
  const home = m.tournamentId && m.stage === 'group' ? homeTable(d.tournaments[m.tournamentId], m.group) : null
  const offHome = home && free && home !== free ? home : null
  const busy = !live && !done && m.players.find((p) => p && all.some((x) => isLive(x) && x.players.includes(p)))

  return (
    <div className="board">
      <Header title={stageLabel(m, all)} back={back}>
        <span className="meta">{m.game}, do {m.raceTo}{m.table && !done ? ` · stół ${m.table}` : ''}</span>
      </Header>

      {live && (
        <div className={`clock ${m.limitMin && left < 300_000 ? 'low' : ''} ${running ? '' : 'paused'}`}>
          <div>
            <strong>{m.limitMin ? (up ? `+${clock(-left)}` : clock(Math.ceil(left / 1000) * 1000)) : clock(played)}</strong>
            <span>{!running ? 'Pauza' : up ? 'Po czasie' : m.limitMin ? `z ${m.limitMin} min` : 'Czas gry'}</span>
          </div>
          <button type="button" onClick={() => set((x) => (running ? act.pause(x, Date.now()) : act.resume(x, Date.now())))}>{running ? 'Pauza' : 'Wznów'}</button>
        </div>
      )}

      <div className="score">
        {([0, 1] as Side[]).map((s) => (
          <button key={s} type="button" className={`side s${s} ${m.winner === s ? 'won' : ''} ${done && m.winner !== s && m.winner !== 'draw' ? 'lost' : ''}`}
            disabled={!live || !running || winner !== null}
            aria-label={live ? `Partia dla: ${names[s]}. Wynik ${m.score[s]}` : `${names[s]}: ${m.score[s]}`}
            onClick={() => set((x) => act.frame(x, s, Date.now()))}>
            <span className="name"><span className={/\S{13}/.test(names[s]) ? 'long' : undefined}>{names[s]}</span></span>
            <span className="num" key={m.score[s]}>{m.score[s]}</span>
            <span className="hint">{done ? (m.winner === s ? 'Wygrana' : m.winner === 'draw' ? 'Remis' : '') : live && winner === null && breaker === s ? <><i className="cue" />Rozbija</> : ''}</span>
          </button>
        ))}
      </div>

      {live && winner === null && m.frames.length > 0 && running && <LastFrame m={m} names={names} set={set} />}
      {live && winner === null && !(m.frames.length > 0 && running) && (
        <p className="tip">
          {!running ? 'Zegar stoi. Wznów, żeby liczyć partie.'
            : 'Dotknij gracza, który wygrał partię.'}
        </p>
      )}

      {winner !== null && (
        <section className="verdict">
          <h2>{winner === 'draw' ? `Remis ${m.score[0]}:${m.score[1]}` : `Wygrywa ${names[winner]} ${m.score[winner]}:${m.score[1 - winner]}`}</h2>
          {up && Math.max(...m.score) < m.raceTo && <p>Czas minął. Przerwana partia się nie liczy.</p>}
          {phoenix(m) !== null && <p className="gold">Feniks! {names[phoenix(m)!]}{isRanked(m) && `: +${PHOENIX} pkt do rankingu`}</p>}
          {m.frames.length > 0 && <LastFrame m={m} names={names} set={set} />}
          <button type="button" className="primary wide" onClick={() => set((x) => act.finish(x, winner, Date.now()))}>Zatwierdź wynik</button>
          {up && Math.max(...m.score) < m.raceTo && (m.frames.at(-1)?.at ?? 0) < m.limitMin * 60_000 && (
            <details>
              <summary>Ostatnie uderzenie przed dzwonkiem wygrało partię</summary>
              <div className="row">
              {([0, 1] as Side[]).map((s) => (
                <button key={s} type="button" onClick={() => set((x) => ({ ...act.frame({ ...x, limitMin: 0 }, s, Date.now()), limitMin: x.limitMin }))}>+1 {names[s]}</button>
              ))}
              </div>
            </details>
          )}
        </section>
      )}

      {live && winner === null && m.shot.on && <Shot m={m} now={now} names={names} running={running} set={set} />}

      {!live && !done && (
        <section className="pad">
          {!known ? <p>Gracze pojawią się tu, gdy skończą się wcześniejsze mecze.</p> : (
            <>
              <div className="field">
                <h2>Kto rozbija?</h2>
                <div className="row break">
                  {([0, 1] as Side[]).map((s) => <button key={s} type="button" aria-pressed={first === s} onClick={() => setFirst(s)}><i className="cue" />{names[s]}</button>)}
                </div>
              </div>
              {busy && <p className="warn">{nameOf(d, busy)} gra teraz inny mecz.</p>}
              {m.tournamentId && !free && <p className="warn">Wszystkie stoły są zajęte.</p>}
              {!busy && offHome && <p className="warn">Stół {offHome} tej grupy jest zajęty.</p>}
              <button type="button" className="primary wide big" disabled={!!busy || first === null}
                onClick={() => set((x) => startMatch(d, { ...x, breaker: first! }, all, Date.now()))}>
                {first === null ? 'Wskaż, kto rozbija' : `Rozpocznij mecz${free ? ` na stole ${free}` : ''}`}
              </button>
            </>
          )}
        </section>
      )}

      {done && !m.bye && <Summary m={m} names={names} set={set} />}

      <div className="foot">
        {live && <button type="button" disabled={!m.frames.length} onClick={() => set(act.undo)}>Cofnij partię</button>}
        {live && <button type="button" aria-pressed={m.shot.on} onClick={() => set((x) => ({ ...x, shot: { ...x.shot, on: !x.shot.on, endsAt: null, leftMs: x.shot.sec * 1000 } }))}>
          {m.shot.on ? 'Wyłącz shot clock' : 'Włącz shot clock'}</button>}
        {known && !m.bye && <button type="button" onClick={() => setMenu(true)}>Więcej</button>}
        {done && <a className="btn primary" href={`#/${back}`}>{m.tournamentId ? 'Wróć do turnieju' : 'Wróć'}</a>}
      </div>

      {menu && (
        <Sheet title="Ustawienia meczu" onClose={() => setMenu(false)}>
          {m.quit ? <p>To walkower po rezygnacji z turnieju. Możesz ją cofnąć na liście meczów, pod przyciskiem „Gracz rezygnuje”.</p> : done && locked ? (
            <p>{m.stage === 'group'
              ? 'Drabinka jest już ułożona na podstawie tego wyniku. Żeby go poprawić, najpierw cofnij drabinkę w zakładce Drabinka.'
              : 'Zwycięzca zaczął już kolejny mecz, więc tego wyniku nie można zmienić.'}</p>
          ) : <Menu m={m} names={names} set={set} close={() => setMenu(false)} tables={m.tournamentId ? d.tournaments[m.tournamentId].tables : 0} />}
        </Sheet>
      )}
    </div>
  )
}

function Shot({ m, now, names, running, set }: { m: Match; now: number; names: string[]; running: boolean; set: (f: (m: Match) => Match) => void }) {
  const left = shotLeft(m.shot, now), sec = Math.ceil(left / 1000), on = m.shot.endsAt !== null && left > 0
  const state = left === 0 ? 'zero' : sec <= 10 ? 'hot' : ''
  return (
    <section className={`shot ${state}`}>
      <button type="button" className="shot-main" disabled={!running} onClick={() => set((x) => act.shotStart(x, Date.now()))}
        aria-label={`Czas na uderzenie: ${sec} sekund. Dotknij, żeby zacząć od nowa`}>
        <strong>{sec}</strong>
        <span>{left === 0 ? 'Koniec czasu! Dotknij: następne uderzenie' : m.shot.endsAt !== null ? 'Dotknij po uderzeniu: od nowa' : 'Dotknij, żeby ruszyć'}</span>
        <i style={{ width: `${Math.min(100, (left / (m.shot.sec * 1000)) * 100)}%` }} />
      </button>
      <div className="row three">
        {([0, 1] as Side[]).map((s) => (
          <button key={s} type="button" disabled={m.shot.extUsed[s] || !running} onClick={() => set((x) => act.shotExtend(x, s, Date.now()))}
            aria-label={`Przedłużenie dla: ${names[s]}`}>
            +{m.shot.ext} s {names[s].split(' ')[0]}
          </button>
        ))}
        <button type="button" disabled={!running || (!on && left === 0)} onClick={() => set((x) => act.shotToggle(x, Date.now()))}>{on ? 'Stop' : 'Start'}</button>
      </div>
    </section>
  )
}

type SetMatch = (f: (m: Match) => Match) => void

function BonusChips({ m, i, set }: { m: Match; i: number; set: SetMatch }) {
  return BONUSES[m.game].map((b) => (
    <button key={b.kind} type="button" className="bonus" aria-pressed={m.frames[i].bonus === b.kind} onClick={() => set((x) => act.tag(x, i, b.kind))}>
      {b.label}{isRanked(m) && ` +${b.pts}`}
    </button>
  ))
}

function LastFrame({ m, names, set }: { m: Match; names: string[]; set: SetMatch }) {
  const i = m.frames.length - 1
  return <div className="last"><span>Partia {i + 1}: {names[m.frames[i].w]}</span><div><BonusChips m={m} i={i} set={set} /></div></div>
}

function Summary({ m, names, set }: { m: Match; names: string[]; set: SetMatch }) {
  const p = matchPoints(m), b = bonusPoints(m), ph = phoenix(m), counted = isRanked(m)
  const pts = counted && (
    <table>
      <thead><tr><th>Punkty</th><th>Mecz</th><th>Bonusy</th><th>Do rankingu</th></tr></thead>
      <tbody>{([0, 1] as Side[]).map((s) => <tr key={s}><td>{names[s]}</td><td>{points(p[s])}</td><td>{b[s] ? `+${b[s]}` : '–'}</td><td><b>{points(p[s] + b[s])}</b></td></tr>)}</tbody>
    </table>
  )
  if (m.walkover) return <section className="pad"><p>Walkower. Partie nie wchodzą do statystyk.</p>{pts}</section>
  return (
    <section className="pad">
      {ph !== null && <p className="gold">Feniks: {names[ph]}{counted && `, +${PHOENIX} pkt`}</p>}
      {pts}
      {m.accMs > 60_000 && <p>Czas gry: {minutes(m.accMs)}{m.score[0] + m.score[1] > 0 && `, średnio ${minutes(m.accMs / (m.score[0] + m.score[1]))} na partię`}</p>}
      {m.frames.length > 0 && (
        <ol className="frames">
          {m.frames.map((f, i) => (
            <li key={i}><b>{i + 1}</b><span>{names[f.w]} <small>{clock(f.at - (m.frames[i - 1]?.at ?? 0))}</small></span><div><BonusChips m={m} i={i} set={set} /></div></li>
          ))}
        </ol>
      )}
      {!fullRecord(m) && (
        <div>
          <h2>Bonusy</h2>
          {BONUSES[m.game].flatMap((x) => ([0, 1] as Side[]).filter((s) => m.score[s] > 0).map((s) => (
            <Stepper key={x.kind + s} label={`${x.label}: ${names[s]}`} value={m.extra?.[x.kind]?.[s] ?? 0} min={0} max={m.score[s] - BONUSES[m.game].reduce((a, y) => a + (y.kind === x.kind ? 0 : m.extra?.[y.kind]?.[s] ?? 0), 0)}
              onChange={(v) => set((y) => {
                const n: [number, number] = [...(y.extra?.[x.kind] ?? [0, 0])]
                n[s] = v
                return { ...y, extra: { ...y.extra, [x.kind]: n } }
              })} />
          )))}
          {phoenixPossible(m) && typeof m.winner === 'number' && (
            <label className="check"><input type="checkbox" checked={!!m.extraPhoenix} onChange={(e) => { const on = e.target.checked; set((y) => ({ ...y, extraPhoenix: on })) }} />Feniks: {names[m.winner]} (wygrana od 0:{m.raceTo - 1})</label>
          )}
        </div>
      )}
    </section>
  )
}

function Menu({ m, names, set, close, tables }: { m: Match; names: string[]; set: (f: (m: Match) => Match) => void; close: () => void; tables: number }) {
  const [s, setS] = useState<[number, number]>(m.score)
  const done = m.winner !== null, bad = !allowsDraw(m) && Math.max(...s) < m.raceTo || Math.min(...s) >= m.raceTo
  return (
    <div className="stack">
      <h3>Wpisz wynik ręcznie</h3>
      <Stepper label={names[0]} value={s[0]} min={0} max={m.raceTo} onChange={(v) => setS([v, s[1]])} />
      <Stepper label={names[1]} value={s[1]} min={0} max={m.raceTo} onChange={(v) => setS([s[0], v])} />
      {bad && <small>{Math.min(...s) >= m.raceTo ? 'Tylko jeden gracz może mieć komplet wygranych.' : `W drabince gra się do końca: ktoś musi mieć ${m.raceTo} wygrane.`}</small>}
      {Math.max(...s) < m.raceTo && !bad && <small>Nikt nie ma {m.raceTo} wygranych, więc mecz liczy się jako skończony na czas.</small>}
      <button type="button" className="primary wide" disabled={bad} onClick={() => { set((x) => act.manual(x, s, Date.now())); close() }}>Zapisz jako wynik końcowy</button>
      {!done && (
        <>
          <h3>Zasady tego meczu</h3>
          <Stepper label="Do ilu wygranych" value={m.raceTo} min={Math.max(1, ...m.score.map((x) => x + 1))} max={25} onChange={(v) => set((x) => ({ ...x, raceTo: v }))} />
          {allowsDraw(m) && <Stepper label="Limit czasu" value={m.limitMin} min={0} max={180} step={5} format={(v) => (v ? `${v} min` : 'brak')} onChange={(v) => set((x) => ({ ...x, limitMin: v }))} />}
          <Stepper label="Czas na uderzenie" value={m.shot.sec} min={10} max={120} step={5} format={(v) => `${v} s`}
            onChange={(v) => set((x) => ({ ...x, shot: { ...x.shot, sec: v, endsAt: null, leftMs: v * 1000 } }))} />
          {tables > 0 && isLive(m) && <Stepper label="Stół" value={m.table ?? 1} min={1} max={tables} onChange={(v) => set((x) => ({ ...x, table: v }))} />}
          <h3>Walkower</h3>
          <div className="row">
            {([0, 1] as Side[]).map((w) => (
              <ConfirmButton key={w} className="" label={`Wygrywa ${names[w]}`} question={`${names[1 - w]} oddaje mecz. Wynik: ${m.raceTo}:0 dla: ${names[w]}.`} action="Zapisz walkower"
                onConfirm={() => { set((x) => act.walkover(x, w, Date.now())); close() }} />
            ))}
          </div>
        </>
      )}
      {done && <button type="button" onClick={() => { set(act.reopen); close() }}>Wznów mecz</button>}
      {isLive(m) && !m.frames.length && (
        <button type="button" onClick={() => { set((x) => ({ ...x, startedAt: null, runningSince: null, accMs: 0, table: null })); close() }}>Cofnij start meczu</button>
      )}
      {m.stage === 'friendly' && (
        <ConfirmButton label="Usuń mecz" question="Mecz zniknie z historii i statystyk sezonu." action="Usuń mecz"
          onConfirm={() => { go(''); removeMatches((x) => x.id !== m.id) }} />
      )}
    </div>
  )
}
