import { useState } from 'react'
import { askCode, enterCode, forgetCode, oldData, syncNow, useCloud } from '../sync'
import { plural, Sheet } from '../ui'

export function CodeForm() {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  return (
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setMsg(await enterCode(code)); setBusy(false) }}>
      <p>Oglądać może każdy. Żeby wpisywać wyniki, podaj kod klubu. Telefon go zapamięta.</p>
      <input value={code} onChange={(e) => setCode(e.target.value)} aria-label="Kod klubu" placeholder="Kod klubu" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={40} />
      {msg && <p className="warn" role="alert">{msg}</p>}
      <button type="submit" className="primary wide" disabled={busy || !code.trim()}>{busy ? 'Sprawdzam…' : 'Włącz wpisywanie'}</button>
    </form>
  )
}

export const CodeSheet = () => (useCloud().ask ? <Sheet title="Kod klubu" onClose={() => askCode(false)}><CodeForm /></Sheet> : null)

export function download(json: string, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  a.download = `${name}-${new Date().toLocaleDateString('sv')}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function CloudSection() {
  const s = useCloud(), old = oldData()
  return (
    <section>
      <h2>Wspólna baza</h2>
      <p role="status">
        {s.status === 'start' ? 'Łączę…' : s.status === 'ok' ? `Połączono, ostatnio o ${new Date(s.last!).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}.` : s.status === 'offline' ? 'Brak połączenia.' : `Błąd: ${s.error}`}
        {s.pending > 0 && ` Czeka na wysłanie: ${plural(s.pending, 'zmiana', 'zmiany', 'zmian')}.`}
      </p>
      {s.editor ? (
        <>
          <p>Ten telefon może wpisywać wyniki.</p>
          <div className="row">
            <button type="button" onClick={() => void syncNow()}>Połącz teraz</button>
            <button type="button" onClick={forgetCode}>Tylko oglądaj</button>
          </div>
        </>
      ) : <CodeForm />}
      {old && <button type="button" onClick={() => download(old, 'bilard-sprzed-bazy')}>Pobierz dane sprzed wspólnej bazy</button>}
    </section>
  )
}
