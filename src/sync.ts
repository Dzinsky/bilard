/**
 * Wspólna baza (Supabase). Aplikacja zawsze pisze najpierw do telefonu, więc działa bez internetu.
 * Co kilka sekund wysyła swoje zmiany i pobiera cudze. Oglądać może każdy, zapis wymaga kodu klubu.
 */
import { useSyncExternalStore } from 'react'
import { CLOUD_KEY, CLOUD_URL } from './config'
import { applyRows, changes, keyOf, toRecords, type Base, type Row } from './merge'
import { getData, onChange, reload, setData, setGuard } from './store'

export const cloud = !!CLOUD_URL
const BASE = 'bilard-baza', CODE = 'bilard-kod', OLD = 'bilard-sprzed-bazy'
const EVERY = 5000, BATCH = 200

interface State {
  linked: boolean // telefon pobrał już wspólne dane
  editor: boolean // ma kod klubu
  ask: boolean // pokaż pytanie o kod
  status: 'start' | 'ok' | 'offline' | 'error'
  pending: number
  last: number | null
  error?: string
}
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* brak miejsca */ } }

/** cursor: do którego rev pobraliśmy. Własny zapis go nie przesuwa, bo wcześniej mógł zapisać ktoś inny. */
interface Known { cursor: number; rows: Base }
let raw = read(BASE)
let known: Known = raw ? JSON.parse(raw) as Known : { cursor: 0, rows: {} }
let state: State = { linked: raw !== null, editor: !!read(CODE), ask: false, status: 'start', pending: 0, last: null }
const subs = new Set<() => void>()
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()) }
export const useCloud = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => state)
export const canEdit = () => !cloud || state.editor
export const askCode = (ask: boolean) => set({ ask })
export const oldData = () => read(OLD)

const saveBase = (rows: Base, cursor = known.cursor) => { known = { cursor, rows }; raw = JSON.stringify(known); write(BASE, raw) }
const hasContent = () => Object.keys(getData().players).length > 0

async function call(path: string, body?: unknown): Promise<unknown> {
  const res = await fetch(`${CLOUD_URL}/rest/v1/${path}`, {
    method: body ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(15_000),
    headers: { apikey: CLOUD_KEY, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  if (!res.ok) throw new Error(`Baza odpowiedziała błędem ${res.status}`)
  return res.json()
}
type Saved = { status: 'ok' | 'zly-kod' | 'brak-kodu' | 'za-duzo-prob'; saved: { tbl: string; id: string; rev: number }[]; conflicts: Row[] }
const send = (code: string, rows: unknown[]) => call('rpc/zapisz', { code, rows }) as Promise<Saved>
const REFUSED = { 'zly-kod': 'To nie jest kod klubu.', 'brak-kodu': 'W bazie nie ustawiono jeszcze kodu klubu.', 'za-duzo-prob': 'Za dużo błędnych prób. Spróbuj za minutę.' }

async function pull() {
  let since = known.cursor
  const rows: Row[] = []
  for (;;) {
    const part = await call(`records?select=tbl,id,data,deleted,rev&rev=gt.${since}&order=rev&limit=1000`) as Row[]
    rows.push(...part)
    if (part.length) since = part.at(-1)!.rev
    if (part.length < 1000) break
  }
  if (!state.linked) {
    if (!rows.length) return // baza jest pusta: zapełni ją pierwszy telefon z kodem
    if (hasContent()) write(OLD, JSON.stringify(getData())) // dane sprzed bazy zostają w kopii
    const d = getData()
    const x = applyRows({ ...d, players: {}, seasons: {}, tournaments: {}, matches: {} }, { 'meta:main': { rev: 0, data: toRecords(d)['meta:main'] } }, rows)
    setData(x.data)
    saveBase(x.base, since)
    set({ linked: true })
  } else if (rows.length) {
    const x = applyRows(getData(), known.rows, rows)
    setData(x.data) // najpierw dane, potem baza: przerwane w połowie tylko wyśle coś drugi raz
    saveBase(x.base, since)
  }
}

async function push(): Promise<void> {
  const code = read(CODE)
  if (!code) return
  for (let i = 0; i < 20; i++) {
    const list = changes(known.rows, toRecords(getData())).slice(0, BATCH)
    if (!list.length) break
    const r = await send(code, list)
    if (r.status === 'zly-kod') { write(CODE, null); set({ editor: false, ask: true }); return }
    if (r.status !== 'ok') throw new Error(REFUSED[r.status])
    const next = { ...known.rows }
    for (const s of r.saved) {
      const c = list.find((x) => x.tbl === s.tbl && x.id === s.id)!
      next[keyOf(s.tbl, s.id)] = { rev: s.rev, data: c.deleted ? null : structuredClone(c.data) }
    }
    saveBase(next)
    set({ linked: true })
    if (r.conflicts.length) {
      const x = applyRows(getData(), known.rows, r.conflicts)
      setData(x.data)
      saveBase(x.base)
    }
  }
}

let busy = false, again = false, timer: ReturnType<typeof setTimeout> | undefined
export async function syncNow(): Promise<void> {
  if (!cloud) return
  if (busy) { again = true; return }
  busy = true
  try {
    await (navigator.locks ? navigator.locks.request('bilard-sync', run) : run())
  } finally {
    busy = false
    if (again) { again = false; void syncNow() }
  }
}
async function run() {
  // Druga karta mogła w międzyczasie zsynchronizować ten sam telefon.
  const seen = read(BASE)
  if (seen !== raw && seen !== null) { raw = seen; known = JSON.parse(seen) as Known; reload(); if (!state.linked) set({ linked: true }) }
  try {
    await pull()
    if (state.editor) await push()
    set({ status: 'ok', last: Date.now(), error: undefined })
  } catch (e) {
    set({ status: e instanceof TypeError || (e as Error).name === 'TimeoutError' ? 'offline' : 'error', error: (e as Error).message })
  }
  set({ pending: state.linked ? changes(known.rows, toRecords(getData())).length : 0 })
}
const soon = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => { void syncNow() }, ms) }

/** Sprawdza kod klubu i włącza wpisywanie. Zwraca komunikat błędu albo null. */
export async function enterCode(input: string): Promise<string | null> {
  const code = input.trim()
  try {
    const r = await send(code, [])
    if (r.status !== 'ok') return REFUSED[r.status]
  } catch { return 'Brak połączenia z bazą. Spróbuj jeszcze raz.' }
  write(CODE, code)
  set({ editor: true, ask: false })
  await syncNow()
  return null
}
export function forgetCode() { write(CODE, null); set({ editor: false }) }

export function initSync() {
  if (!cloud) return
  setGuard(() => { if (!state.editor) set({ ask: true }); return state.editor })
  onChange(() => { if (state.editor) soon(300) })
  addEventListener('online', () => soon(100))
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(100) })
  setInterval(() => { if (document.visibilityState === 'visible') void syncNow() }, EVERY)
  void syncNow()
}
