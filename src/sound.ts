let ctx: AudioContext | null = null
/** Przeglądarki pozwalają na dźwięk dopiero po dotknięciu ekranu. */
export function unlockSound() {
  try { ctx ??= new AudioContext(); void ctx.resume() } catch { /* bez dźwięku */ }
}
export function beep(freq = 880, ms = 120, times = 1) {
  navigator.vibrate?.(Array.from({ length: times * 2 - 1 }, () => ms))
  if (!ctx) return
  for (let i = 0; i < times; i++) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + (i * ms * 2) / 1000
    o.frequency.value = freq
    g.gain.setValueAtTime(0.35, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000)
    o.connect(g).connect(ctx.destination)
    o.start(t)
    o.stop(t + ms / 1000)
  }
}
