import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Data, Id, Match } from './types'
import { act, isLive, stageLabel, tableFor } from './logic'

export const go = (path: string) => { location.hash = path }

export function useRoute(): string[] {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  const [r, set] = useState(read)
  useEffect(() => {
    const f = () => { set(read()); scrollTo(0, 0) }
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  return r
}

export function useNow(ms: number, on = true) {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    if (!on) return
    set(Date.now())
    const t = setInterval(() => set(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms, on])
  return now
}

export const nameOf = (d: Data, id: Id | null | undefined) => (id ? d.players[id]?.name ?? '?' : '—')
export const clock = (ms: number) => {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600)
  const p = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}`
}
export const minutes = (ms: number) => `${Math.max(1, Math.round(ms / 60_000))} min`
export const dateLabel = (iso: string) =>
  new Date(`${iso}T12:00`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' })
export const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–')
export const points = (n: number) => n.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const num = (n: number) => n.toLocaleString('pl-PL', { maximumFractionDigits: 2 })
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')
export const plural = (n: number, one: string, few: string, many: string) =>
  `${n} ${n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many}`

export function Header({ title, back, children }: { title: string; back?: string; children?: ReactNode }) {
  return (
    <header className="top">
      {back !== undefined && <a className="back" href={`#/${back}`} aria-label="Wróć">‹</a>}
      <h1>{title}</h1>
      {children}
    </header>
  )
}

export function Tabs<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  )
}

export function Stepper({ label, value, min, max, step = 1, onChange, format = String }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string
}) {
  const to = (v: number) => onChange(Math.min(max, Math.max(min, v)))
  return (
    <div className="stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" aria-label={`${label}: mniej`} disabled={value <= min} onClick={() => to(value - step)}>−</button>
      <output>{format(value)}</output>
      <button type="button" aria-label={`${label}: więcej`} disabled={value >= max} onClick={() => to(value + step)}>+</button>
    </div>
  )
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="sheet-in">
        <div className="sheet-head"><h2>{title}</h2><button type="button" className="quiet" onClick={onClose}>Zamknij</button></div>
        {children}
      </div>
    </dialog>
  )
}

/** Przycisk nieodwracalnej czynności: pyta, zanim ją wykona. */
export function ConfirmButton({ label, question, action, onConfirm, className = 'danger' }: {
  label: string; question: string; action: string; onConfirm: () => void; className?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <Sheet title={label} onClose={() => setOpen(false)}>
          <p>{question}</p>
          <button type="button" className="danger wide" onClick={() => { setOpen(false); onConfirm() }}>{action}</button>
        </Sheet>
      )}
    </>
  )
}

export function MatchRow({ d, m, all, note, dim, showStage = true }: { d: Data; m: Match; all: Match[]; note?: string; dim?: boolean; showStage?: boolean }) {
  const live = isLive(m), done = m.winner !== null
  const info = [showStage && stageLabel(m, all), m.table && !done && `stół ${m.table}`, m.walkover && 'walkower', done && !m.walkover && !m.bye && Math.max(...m.score) < m.raceTo && 'na czas', note].filter(Boolean).join(' · ')
  return (
    <a className={`match ${live ? 'live' : ''} ${dim ? 'dim' : ''}`} href={`#/m/${m.id}`}>
      <span className={`n ${m.winner === 0 ? 'win' : ''}`}>{nameOf(d, m.players[0])}</span>
      <span className="s">{done || live ? `${m.score[0]}:${m.score[1]}` : 'vs'}</span>
      <span className={`n r ${m.winner === 1 ? 'win' : ''}`}>{nameOf(d, m.players[1])}</span>
      {info && <small>{live && <b>Trwa</b>}{info}</small>}
    </a>
  )
}

export const startMatch = (d: Data, m: Match, ms: Match[], now: number, table?: number | null) =>
  act.start(m, now, table !== undefined ? table : m.tournamentId ? tableFor(d.tournaments[m.tournamentId], ms, m) : null)
