'use strict'
// Pomocnik prowadzącego grę w mafię. Stan trzymany w pamięci telefonu (localStorage).

const KEY = 'mafia-v1'
const START = [
  ['Szwedi', 'Adam', 'M'], ['Trzonek', 'Adrian', 'M'], ['Agatka', 'Agata', 'K'], ['Ruda', 'Agnieszka', 'K'],
  ['Ariel', 'Ariel', 'M'], ['Bartosz', 'Bartosz', 'M'], ['Czarek', 'Cezary', 'M'], ['Wolak', 'Dawid', 'M'],
  ['Mordzia', 'Gracjan', 'M'], ['Kasia', 'Katarzyna', 'K'], ['Kapi', 'Maciej', 'M'], ['Rudy', 'Maciej', 'M'],
  ['Marcin', 'Marcin', 'M'], ['Marta', 'Marta', 'K'], ['Monia', 'Monika', 'K'], ['Nikola', 'Nikola', 'K'],
  ['Paulina', 'Paulina', 'K'], ['Siksa', 'Paulina', 'K'], ['Paweł', 'Paweł', 'M'], ['Remik', 'Remigiusz', 'M'],
].map(([name, real, sex], i) => ({ id: i + 1, name, real, sex, plays: true }))

const FULL = {
  Don: 1, 'Kochanek z mafii': 1, Mafioso: 3,
  Medium: 1, Ksiądz: 1, Lekarz: 1, Detektyw: 1, Asystent: 1, Myśliwy: 1, Twardziel: 1, Anioł: 1,
  'Kochanek z miasta': 1, Bracia: 2, Rewolwerowiec: 1, Błazen: 1, Mieszkaniec: 3,
}
// Co się zmienia, gdy graczy jest o jednego mniej. Kolejne kroki się sumują.
const STEPS = {
  20: { Mieszkaniec: -1 }, 19: { Mafioso: -1 }, 18: { Mieszkaniec: -1 }, 17: { Mieszkaniec: -1 },
  16: { Rewolwerowiec: -1 }, 15: { Błazen: -1 }, 14: { Mafioso: -1 }, 13: { Bracia: -2, Mieszkaniec: 1 },
  12: { Mieszkaniec: -1 }, 11: { 'Kochanek z mafii': -1, 'Kochanek z miasta': -1, Mafioso: 1 }, 10: { Mafioso: -1 },
}
const MIN = 10, MAX = 20
function deck(n) {
  const d = { ...FULL }
  for (let k = MAX; k >= n; k--) for (const r in STEPS[k]) d[r] += STEPS[k][r]
  return d
}
const TIMES = { obrady: 180, duchy: 60, obrona: 15 }
const tm = (k) => (S.times && S.times[k]) || TIMES[k]
const mafiaCount = (d) => d.Don + d.Mafioso + d['Kochanek z mafii']

// ---------- stan ----------
let S = load()
let sel = []        // zaznaczone kafelki na bieżącym ekranie
let view = null     // nakładka: 'kto' | 'edit' | {edit:id} | {fix:id}
let timer = null    // {left, total, on}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY))
    if (s && Array.isArray(s.players)) return s
  } catch { /* brak albo uszkodzony zapis */ }
  return { players: START, count: MAX, screen: 'start', game: null, hist: [] }
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)) } catch { S.hist = S.hist.slice(-5) } }
const snap = () => { S.hist.push(JSON.stringify({ screen: S.screen, game: S.game })); if (S.hist.length > 40) S.hist.shift() }

const G = () => S.game
const P = (id) => G().ps.find((p) => p.id === id)
const N = (id) => P(id).name
const alive = () => G().ps.filter((p) => p.alive)
const ghosts = () => G().ps.filter((p) => !p.alive)
const isMaf = (p) => p.role === 'Don' || p.role === 'Mafioso'
const mafia = () => alive().filter(isMaf)
const holder = (role) => alive().find((p) => p.role === role)
const names = (arr) => { const n = arr.map((p) => p.name); return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' i ' + n[n.length - 1] }
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const letters = (t) => [...t.normalize('NFC')].filter((c) => /\p{L}/u.test(c)).length

// ---------- klocki ekranu ----------
const read = (t) => `<div class="read"><b>Czytasz na głos</b>${t}</div>`
const note = (t) => `<div class="note">${t}</div>`
const fake = (t) => `<div class="fake">${t}</div>`
function tiles(list, off = [], sub = () => '') {
  return `<div class="grid">${list.map((p) => `<button class="t${sel.includes(p.id) ? ' on' : ''}" data-a="tile" data-v="${p.id}" aria-pressed="${sel.includes(p.id)}"${off.includes(p.id) ? ' disabled' : ''}>${esc(p.name)}${sub(p) ? `<small>${sub(p)}</small>` : ''}</button>`).join('')}</div>`
}
function clock(sec) {
  if (!timer || timer.total !== sec) { stopTimer(); timer = { left: sec, total: sec, on: false } }
  return `<div class="timer" id="timer"><strong>${mmss(timer.left)}</strong><button data-a="time">${timer.on ? 'Pauza' : 'Start'}</button><button data-a="reset" aria-label="Zeruj czas">Od nowa</button></div>`
}
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
function stopTimer() { if (timer) clearInterval(timer.h); timer = null }
const SKULL = '<svg class="skull" viewBox="0 0 24 24" role="img" aria-label="nie żyje"><path fill="currentColor" fill-rule="evenodd" d="M12 2C7 2 3.5 5.600 3.500 10.200c0 2.900 1.300 5 3.500 6.300V20h2.200v-2h1.500v2h2.600v-2h1.500v2H17v-3.500c2.200-1.300 3.500-3.400 3.500-6.300C20.500 5.600 17 2 12 2ZM8.500 9a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm7 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM12 13l1.200 2.500h-2.400L12 13Z"/></svg>'
// Cała mafia: żywi na czerwono, zmarli przekreśleni z czaszką, przy Donie dopisek.
function mafiaList(right) {
  const m = G().ps.filter(isMaf).sort((a, b) => b.alive - a.alive || (b.role === 'Don') - (a.role === 'Don'))
  if (!m.length) return '<p>Mafia nie jest jeszcze zaznaczona.</p>'
  return `<ul>${m.map((p) => `<li${p.alive ? '' : ' class="dead"'}><span>${p.alive ? '' : SKULL}<b class="maf">${esc(p.name)}</b>${p.role === 'Don' ? ' <span class="gold">Don</span>' : ''}</span><span class="dim">${!p.alive ? 'nie żyje' : right ? right(p) : 'żyje'}</span></li>`).join('')}</ul>`
}
const cheat = () => `<div class="note"><b>Mafia</b>${mafiaList()}</div>`

// ---------- noc ----------
const MARK = ['Twardziel', 'Myśliwy', 'Anioł', 'Błazen', 'Rewolwerowiec']
function nightSteps() {
  const g = G(), d = g.deck, s = []
  if (g.night === 1) {
    for (const r of MARK) if (d[r]) s.push('mark:' + r)
    if (d['Kochanek z miasta']) s.push('kochankowie')
    if (d.Bracia) s.push('bracia')
    s.push('asystent', 'mafia-kto', 'mafia-don')
  }
  s.push('mafia-cel', 'ksiadz', 'karty', 'zaswiaty', 'medium')
  if (g.night === 1) s.push('lekarz-kto')
  s.push('lekarz', 'detektyw')
  return s
}
const taken = () => G().ps.filter((p) => p.role).map((p) => p.id)
const lastOff = (key, pool) => { const l = G().last[key]; return l && !(key !== 'lekarz' && key !== 'duchy' && pool.length === 1) ? [l] : [] }

// Każdy krok: html, ile kafelków (need), co zrobić po „Dalej” (go), czy wolno pominąć (skip)
function step(id) {
  const g = G(), all = g.ps, live = alive(), gh = ghosts(), first = g.night === 1
  if (id.startsWith('mark:')) {
    const r = id.slice(5)
    return { title: r, need: 1, html: read(`${r}, podnieś rękę. Oczy zostają zamknięte.`) + tiles(all, taken()), go: () => { P(sel[0]).role = r } }
  }
  const T = {
    kochankowie: () => ({
      title: 'Kochankowie', need: 2,
      html: read('Budzą się Kochankowie. Poznajcie się.<br>Kochankowie zasypiają.') + note('Zaznacz oboje. Który jest z mafii, wyjdzie za chwilę.') + tiles(all, taken()),
      go: () => { g.lovers = [...sel] },
    }),
    bracia: () => ({ title: 'Bracia', need: 0, html: read('Budzą się Bracia. Poznajcie się.<br>Bracia zasypiają.') + note('Tu nic nie zaznaczasz.'), go() {} }),
    asystent: () => ({
      title: 'Asystent', need: 1,
      html: read('Budzi się Asystent.<br>Detektyw, podnieś rękę. Oczy zostają zamknięte.<br>Detektyw opuszcza rękę, Asystent zasypia.') + note('Zaznacz Detektywa, czyli tego, kto podnosi rękę.') + tiles(all, [...taken(), ...(g.lovers || [])]),
      go: () => { P(sel[0]).role = 'Detektyw' },
    }),
    'mafia-kto': () => {
      const m = mafiaCount(g.deck), lov = sel.filter((x) => (g.lovers || []).includes(x)).length
      const bad = sel.length === m && g.lovers && lov !== 1
      return {
        title: 'Mafia', need: m, bad,
        html: read('Budzi się mafia. Poznajcie się.') + note(`Zaznacz całą mafię: ${sel.length} z ${m}.`) +
          (bad ? '<p class="err">Z mafią powinien wstać dokładnie jeden z Kochanków. Sprawdź zaznaczenie.</p>' : '') +
          tiles(all, taken(), (p) => (g.lovers || []).includes(p.id) ? 'kochanek' : ''),
        go: () => { sel.forEach((x) => { P(x).role = 'Mafioso' }) },
      }
    },
    'mafia-don': () => ({
      title: 'Mafia: Don', need: 1,
      html: read('Donie, podnieś rękę, żeby mafia wiedziała, kto jest szefem.') + tiles(all.filter(isMaf), g.lovers || [], (p) => (g.lovers || []).includes(p.id) ? 'kochanek' : ''),
      go: () => { P(sel[0]).role = 'Don'; g.don = sel[0] },
    }),
    'mafia-cel': () => ({
      title: 'Mafia', need: 1, skip: 'Nikogo',
      html: read((first ? '' : 'Budzi się mafia. ') + 'Wskażcie, kto dziś zginie.<br>Mafia zasypia.') + (first ? '' : cheat()) + tiles(live, [], (p) => isMaf(p) ? 'mafia' : ''),
      go: () => { g.n.victim = sel[0] ?? null },
    }),
    ksiadz: () => {
      if (first) return { title: 'Ksiądz', need: 1, html: read('Budzi się Ksiądz. Podnieś rękę.<br>Ksiądz zasypia.') + note('Zaznacz, kto jest Księdzem. Duchów jeszcze nie ma, więc karty nie daje.') + tiles(all, [...taken(), ...(g.lovers || [])]), go: () => { P(sel[0]).role = 'Ksiądz' } }
      return ghostPick('ksiadz', 'Ksiądz', 'Budzi się Ksiądz. Wskaż ducha, który dostanie kartę.<br>Ksiądz zasypia.', 'Wskazany duch dobiera kartę mocy.')
    },
    karty: () => {
      const t = read('Budzą się zaświaty. Duchy, kto chce zagrać kartę?')
      if (!gh.length) return { title: 'Karty duchów', need: 0, html: t + fake('Nie ma żadnego ducha. Odczekaj chwilę i czytaj dalej.'), go() {} }
      return {
        title: 'Karty duchów', need: 0,
        html: t + '<button class="big alt" data-a="cards">Zagraj kartę</button><button class="big alt" data-a="maf">Sprawdź mafię</button>' +
          (g.n.played.length ? note(`<b>Zagrane tej nocy:</b> ${g.n.played.join(', ')}`) : '') + note(`<b>Duchy:</b> ${esc(names(gh))}`),
        go() {},
      }
    },
    zaswiaty: () => {
      const t = read('Duchy, rozmawiajcie na migi.'), t2 = read('Koniec rozmów. Wskażcie jedną żywą osobę, którą nawiedzacie.<br>Zaświaty zasypiają.')
      if (!gh.length) return { title: 'Zaświaty', need: 0, html: t + t2 + fake('Nie ma żadnego ducha. Odczekaj chwilę i czytaj dalej.'), go() {} }
      return {
        title: 'Zaświaty', need: 1, skip: 'Brak zgody',
        html: t + clock(tm('duchy')) + t2 + note('Liczy się większość. Ta osoba jutro nie mówi.') + tiles(live, lastOff('duchy', live)),
        go: () => { g.n.haunt = sel[0] ?? null; g.last.duchy = sel[0] ?? null },
      }
    },
    medium: () => {
      if (first) return { title: 'Medium', need: 1, html: read('Budzi się Medium. Podnieś rękę.<br>Medium zasypia.') + note('Zaznacz, kto jest Medium. Duchów jeszcze nie ma, więc z nikim nie rozmawia.') + tiles(all, [...taken(), ...(g.lovers || [])]), go: () => { P(sel[0]).role = 'Medium' } }
      return ghostPick('medium', 'Medium', 'Budzi się Medium. Wskaż ducha, z którym chcesz porozmawiać.<br>Medium i duch zasypiają.', 'Wskazany duch otwiera oczy. Rozmawiają na migi.', 30)
    },
    'lekarz-kto': () => ({ title: 'Lekarz', need: 1, html: read('Budzi się Lekarz. Podnieś rękę.') + note('Zaznacz, kto jest Lekarzem.') + tiles(all, [...taken(), ...(g.lovers || [])]), go: () => { P(sel[0]).role = 'Lekarz' } }),
    lekarz: () => {
      const h = holder('Lekarz'), t = read((first ? '' : 'Budzi się Lekarz. ') + 'Wskaż, kogo dziś chronisz.<br>Lekarz zasypia.')
      if (!h) return { title: 'Lekarz', need: 0, html: t + fake('Lekarz nie żyje. Udawaj: odczekaj chwilę i czytaj dalej.'), go: () => { g.n.doc = null; g.last.lekarz = null } }
      return { title: 'Lekarz', need: 1, skip: 'Nikogo', html: t + note(`Patrz na: <b>${esc(h.name)}</b>. Kogo dziś chroni?`) + tiles(live, lastOff('lekarz', live)), go: () => { g.n.doc = sel[0] ?? null; g.last.lekarz = sel[0] ?? null } }
    },
    detektyw: () => {
      const h = holder('Detektyw'), t = read('Budzi się Detektyw. Wskaż, kogo sprawdzasz.<br>Detektyw zasypia.')
      if (!h) return { title: 'Detektyw', need: 0, html: t + fake('Detektyw nie żyje. Udawaj: odczekaj chwilę i czytaj dalej.'), go() {} }
      return {
        title: 'Detektyw', need: 0,
        html: t + note(`Patrz na: <b>${esc(h.name)}</b>. Pokaż kciukiem, czy wskazana osoba jest z mafii.`) +
          `<div class="note">${mafiaList((p) => p.role === 'Don' ? 'pokaż: niewinny' : 'pokaż: mafia')}<p style="margin:0">Wszyscy pozostali: niewinni.</p></div>`,
        go() {},
      }
    },
  }
  return T[id]()
}
function ghostPick(key, role, text, info, sec) {
  const g = G(), h = holder(role), gh = ghosts(), t = read(text)
  const clear = () => { g.last[key] = null }
  if (!h) return { title: role, need: 0, html: t + fake(`${role} nie żyje. Udawaj: odczekaj chwilę i czytaj dalej.`), go: clear }
  if (!gh.length) return { title: role, need: 0, html: t + fake('Nie ma żadnego ducha. Odczekaj chwilę i czytaj dalej.'), go: clear }
  return { title: role, need: 1, skip: 'Nikogo', html: t + note(`Patrz na: <b>${esc(h.name)}</b>. ${info}`) + (sec ? clock(sec) : '') + tiles(gh, lastOff(key, gh)), go: () => { g.last[key] = sel[0] ?? null } }
}

// ---------- karty duchów ----------
const CARDS = {
  'O mafii': ['Prześwietlenie', 'Trójka', 'Płeć', 'Sąsiedzi', 'Licznik', 'Wskazanie', 'Imię Dona'],
  Głosowanie: ['Klątwa', 'Podwójny głos', 'Głos zza grobu', 'Bez obrad', 'Ułaskawienie'],
  Akcje: ['Tarcza', 'Zapraszamy na naszą stronę', 'Wizja', 'Wracasz do gry', 'Ostatnie słowo'],
}
const QUIET = note('Tej karty nie ogłaszaj na głos.')
function cardView(c) {
  const g = G(), live = alive(), gh = ghosts(), m = mafia()
  const say = (t) => read(`Duch zagrywa kartę ${c}. ${t}`)
  const mark = (p) => sel.includes(p.id) ? (isMaf(p) ? 'mafia' : 'nie mafia') : ''
  const one = (text, go, list = live) => ({ need: 1, html: QUIET + note(text) + tiles(list), go })
  const flag = (text, go) => ({ need: 0, html: QUIET + note(text), go })
  const T = {
    Prześwietlenie: () => ({ need: 0, max: 2, html: say('Wskaż dwie osoby, jedną po drugiej.') + note('Stuknij wskazaną osobę, a zobaczysz odpowiedź. Pokaż ją kciukiem.') + tiles(live, [], mark) }),
    Trójka: () => ({ need: 0, max: 3, html: say('Wskaż trzy osoby.') + tiles(live) + (sel.length === 3 ? `<div class="ans">Pokaż na palcach: ${sel.filter((x) => isMaf(P(x))).length}</div>` : note(`Zaznacz trzy wskazane osoby: ${sel.length} z 3.`)) }),
    Płeć: () => ({ need: 0, html: say('Najpierw kobiety, potem mężczyźni.') + `<div class="ans">Kobiety: ${m.filter((p) => p.sex === 'K').length}<br>Mężczyźni: ${m.filter((p) => p.sex === 'M').length}</div>` }),
    Sąsiedzi: () => ({ need: 0, html: say('Wskaż jedną osobę.') + note('Spójrz na jej najbliższych żywych sąsiadów z lewej i z prawej. Pokaż na palcach, ilu z nich jest z mafii.') + cheat() }),
    Licznik: () => ({ need: 0, html: say('Dowiadujesz się, ilu mafiosów żyje.') + `<div class="ans">Pokaż na palcach: ${m.length}</div>` }),
    Wskazanie: () => ({ need: 0, html: say('Poznajesz jednego mafiosa.') + note('Wskaż palcem jedną z tych osób.') + cheat() }),
    'Imię Dona': () => { const d = P(g.don); return { need: 0, html: say('Dowiadujesz się, ile liter ma imię Dona.') + `<div class="ans">Pokaż na palcach: ${letters(d.real)}</div>` + note(`Don to ${esc(d.name)}, prawdziwe imię: ${esc(d.real)}.`) } },
    Klątwa: () => one('Kto jutro nie głosuje?', () => { g.n.curse.push(sel[0]) }),
    'Podwójny głos': () => one('Czyj głos jutro liczy się za dwa?', () => { g.n.dbl.push(sel[0]) }),
    'Głos zza grobu': () => one('Który duch zagrał kartę? Jutro głosuje razem z żywymi.', () => { g.n.ghostVote.push(sel[0]) }, gh),
    'Bez obrad': () => flag('Jutro nikt nie rozmawia, od razu jest głosowanie.', () => { g.n.nodebate = true }),
    Ułaskawienie: () => flag('Jeśli miasto wyrzuci jutro kogoś ze swoich, ta osoba przeżyje. Aplikacja o tym przypomni.', () => { g.n.pardon = true }),
    Tarcza: () => one('Kto dostaje tarczę? Przeżyje najbliższą śmierć.', () => { P(sel[0]).shield = true }),
    'Zapraszamy na naszą stronę': () => one('Kto ginie tej nocy? Lekarz przed tym nie chroni.', () => { g.n.kills.push(sel[0]) }),
    'Ostatnie słowo': () => one('Który duch zagrał kartę? Jutro w dzień może mówić na głos przez 15 sekund.', () => { g.n.word.push(sel[0]) }, gh),
    Wizja: () => ({ need: 0, html: QUIET + note('Duch wskazuje żywą osobę. Dotknij jej, niech otworzy oczy. Duch przekazuje jej coś na migi.') + clock(20) }),
    'Wracasz do gry': () => one('Który duch wraca? Rano ożyje jako zwykły mieszkaniec. Zagraną kartę odłóż, nie wtasowuj jej z powrotem.', () => { g.n.returns.push(sel[0]) }, gh.filter((p) => !g.n.returns.includes(p.id))),
  }
  return T[c]()
}

// ---------- śmierć ----------
function die(id, by) {
  const g = G(), p = P(id), r = g.res
  if (!p.alive) return
  if (p.shield) { p.shield = false; r.notes.push(`${p.name}: uratowała go lub ją Tarcza. Tarcza się zużyła.`); return }
  if (p.role === 'Twardziel' && !p.tough) { p.tough = true; r.notes.push(`${p.name} to Twardziel i przeżywa pierwszą śmierć. Następnej już nie.`); return }
  p.alive = false
  g.deaths++
  r.dead.push({ id, pile: Math.floor(((g.deaths - 1) % 20) / 5) + 1 })
  if (p.role === 'Błazen' && by === 'miasto') r.notes.push(`${p.name} to Błazen. Miasto wyrzuciło go w głosowaniu, więc wygrywa. Gra toczy się dalej.`)
  if (p.role === 'Myśliwy') g.q.push({ t: 'mysliwy', id })
  if (p.role === 'Anioł') g.q.push({ t: 'aniol', id })
  if (g.lovers && g.lovers.includes(id)) {
    const other = g.lovers.find((x) => x !== id)
    g.lovers = null
    if (P(other).alive) { r.notes.push(`${p.name} i ${N(other)} to Kochankowie, giną razem.`); die(other, 'kochanek') }
  }
}
function revive(id, role) {
  const p = P(id)
  Object.assign(p, { alive: true, role, shield: false, tough: false })
  G().res.back.push(id)
}
const newRes = (from) => ({ from, dead: [], notes: [], back: [], msg: '' })
const newNight = () => ({ victim: null, doc: null, haunt: null, kills: [], returns: [], curse: [], dbl: [], ghostVote: [], word: [], nodebate: false, pardon: false, played: [] })

function morning() {
  const g = G(), n = g.n
  g.res = newRes('noc')
  if (n.victim) {
    if (n.victim === n.doc) g.res.notes.push(`Mafia zaatakowała: ${N(n.victim)}. Lekarz uratował tę osobę.`)
    else die(n.victim, 'mafia')
  }
  n.kills.forEach((x) => die(x, 'duch'))
  n.returns.forEach((x) => { if (!P(x).alive) revive(x, 'Mieszkaniec') })
  g.eff = { mute: n.haunt, curse: n.curse, dbl: n.dbl, ghostVote: n.ghostVote, word: n.word, nodebate: n.nodebate, pardon: n.pardon }
  g.accused = []
  S.screen = 'wynik'
}
function startNight() {
  const g = G()
  g.night++; g.i = 0; g.n = newNight(); g.eff = null
  S.screen = 'noc'
}
// Losuje, kto zaczyna głosowanie: ktoś żywy, kogo nie obejmuje Klątwa.
function startVote() {
  const g = G(), l = alive().filter((p) => !g.eff.curse.includes(p.id))
  g.first = l.length ? l[Math.floor(Math.random() * l.length)].id : null
  S.screen = 'glos'
}
function winner() {
  const m = mafia().length, c = alive().length - m
  if (!m) return 'Cała mafia nie żyje. Wygrywa miasto!'
  if (m >= c) return `Mafii jest już tyle, co reszty miasta (${m} na ${c}). Wygrywa mafia!`
  return ''
}

// ---------- ekrany ----------
function screen() {
  const g = G()
  const T = {
    start: () => ({
      html: `<h1 style="font-size:48px;margin-top:12vh;text-align:center">Mafia</h1><p class="dim" style="text-align:center;margin-bottom:32px">Pomocnik prowadzącego</p>` +
        (g ? `<button class="big" data-a="resume">Wróć do trwającej gry</button>` : '') + `<button class="big${g ? ' alt' : ''}" data-a="new">Nowa gra</button><button class="big alt" data-a="people">Lista graczy</button><button class="big alt" data-a="times">Limity czasu</button>`,
    }),
    gracze: () => {
      const on = S.players.filter((p) => p.plays).length, diff = on - S.count
      return {
        title: 'Nowa gra',
        html: `<h1>Ilu graczy?</h1><div class="num"><button data-a="count" data-v="-1" aria-label="Mniej">−</button><strong>${S.count}</strong><button data-a="count" data-v="1" aria-label="Więcej">+</button></div><p class="dim" style="text-align:center">Bez Ciebie, od ${MIN} do ${MAX}.</p>` +
          `<h2>Kto nie gra?</h2><p>${diff > 0 ? `Stuknij jeszcze <b>${diff}</b> ${diff === 1 ? 'osobę, która nie gra' : 'osoby, które nie grają'}.` : diff < 0 ? `Brakuje graczy: <b>${-diff}</b>. Przywróć kogoś albo dodaj go na liście.` : 'Skład się zgadza.'}</p>` +
          `<div class="grid">${S.players.map((p) => `<button class="t" data-a="plays" data-v="${p.id}" aria-pressed="${!p.plays}" style="${p.plays ? '' : 'opacity:.4;text-decoration:line-through'}">${esc(p.name)}</button>`).join('')}</div><button class="link" data-a="people">Edytuj listę graczy</button>`,
        bar: [['toDeck', 'Dalej: talia', diff !== 0]],
      }
    },
    talia: () => {
      const d = deck(S.count), row = (r, n) => `<li><span class="${['Don', 'Mafioso', 'Kochanek z mafii'].includes(r) ? 'maf' : ''}">${r}</span><b>${n}</b></li>`
      const out = Object.keys(FULL).filter((r) => FULL[r] > d[r]), stay = Object.keys(FULL).filter((r) => d[r])
      const spare = FULL.Mafioso > d.Mafioso
      return {
        title: `Talia na ${S.count} graczy`,
        html: `<h1>Wyjmij z talii</h1><ul>${out.map((r) => row(r, FULL[r] - d[r])).join('')}</ul><h1>Zostają w talii</h1><p class="dim">${S.count} kart, w tym ${mafiaCount(d)} z mafii.</p><ul>${stay.map((r) => row(r, d[r])).join('')}</ul>` +
          note(`<b>Odłóż dla Anioła:</b> z wyjętych kart weź ${spare ? 'jednego mafiosa i jednego mieszkańca, potasuj je' : 'mieszkańca'} i połóż zakryte.`) +
          note('<b>Karty „Po śmierci”:</b> cztery kupki po pięć, w każdej jeden duch mafii.'),
        bar: [['begin', 'Karty rozdane, zacznij noc']],
      }
    },
    noc: () => {
      const steps = nightSteps(), s = step(steps[g.i])
      const ok = sel.length === s.need && !s.bad, bar = []
      if (s.skip && !sel.length) bar.push(['next', s.skip, false, 'alt'])
      if (!s.skip || sel.length) bar.push(['next', g.i === steps.length - 1 ? 'Rano' : 'Dalej', !ok])
      return { title: `Noc ${g.night}, krok ${g.i + 1} z ${steps.length}`, html: (g.i === 0 ? read('Zapada noc. Wszyscy zamykają oczy.') : '') + `<h1>${s.title}</h1>` + s.html, bar }
    },
    karta: () => {
      if (!g.card) return { title: 'Karty duchów', html: '<h1>Jaka karta?</h1>' + Object.entries(CARDS).map(([k, v]) => `<h2>${k}</h2><div class="grid cards">${v.map((c) => `<button class="t" data-a="card" data-v="${c}">${c}</button>`).join('')}</div>`).join(''), bar: [['cardBack', 'Wróć', false, 'alt']] }
      const c = cardView(g.card)
      return { title: 'Karty duchów', html: `<h1>${g.card}</h1>` + c.html, bar: [['cardDone', 'Gotowe', sel.length < c.need]] }
    },
    wynik: () => {
      const r = g.res, q = g.q[0], dead = r.dead.map((x) => P(x.id)), back = r.back.map(P)
      let t = ''
      if (r.from === 'noc') t = 'Miasto się budzi.<br>' + (dead.length ? `Tej nocy ${dead.length === 1 ? 'ginie' : 'giną'}: ${esc(names(dead))}.` : 'Tej nocy nikt nie zginął.')
      else if (dead.length) t = `${dead.length === 1 ? 'Ginie' : 'Giną'}: ${esc(names(dead))}.`
      else t = r.msg || 'Nikt nie ginie.'
      if (back.length) t += `<br>Do żywych ${back.length === 1 ? 'wraca' : 'wracają'}: ${esc(names(back))}.`
      let h = `<h1>${{ noc: `Dzień ${g.night}: poranek`, glos: 'Po głosowaniu', strzal: 'Strzał' }[r.from]}</h1>` + read(t)
      if (r.notes.length) h += note('<b>Tylko dla Ciebie</b><br>' + r.notes.map(esc).join('<br>'))
      if (q && q.t === 'mysliwy') return { title: 'Myśliwy', html: h + note(`<b>${esc(N(q.id))} to Myśliwy.</b> Kogo zabiera ze sobą?`) + tiles(alive()), bar: sel.length ? [['hunt', 'Dalej']] : [['hunt', 'Nikogo', false, 'alt']] }
      if (q && q.t === 'aniol') {
        const gh = ghosts().filter((p) => p.id !== q.id)
        if (!gh.length) return { title: 'Anioł', html: h + note(`<b>${esc(N(q.id))} to Anioł,</b> ale nie ma ducha, którego można wskrzesić.`), bar: [['angel', 'Dalej']] }
        return {
          title: 'Anioł',
          html: h + note(`<b>${esc(N(q.id))} to Anioł.</b> Kogo wskrzesza?`) + tiles(gh) + (sel.length ? note(`${esc(N(sel[0]))} losuje jedną z zakrytych kart i pokazuje ją tylko Tobie. Co wylosowała ta osoba?`) : ''),
          bar: sel.length ? [['angel', 'Mieszkaniec', false, 'alt', 'Mieszkaniec'], ...(FULL.Mafioso > g.deck.Mafioso ? [['angel', 'Mafioso', false, '', 'Mafioso']] : [])] : [['angel', 'Nikogo', false, 'alt']],
        }
      }
      if (r.dead.length) h += note('<b>Nowe duchy</b><br>' + r.dead.filter((x) => !P(x.id).alive).map((x) => `${esc(N(x.id))}: karta „Po śmierci” z kupki ${x.pile} i jedna karta mocy`).join('<br>'))
      const w = winner()
      if (w) h += `<div class="win">${w}</div>`
      const go = r.from === 'glos' ? 'Zacznij noc' : r.from === 'noc' ? 'Zacznij dzień' : 'Wróć do dnia'
      return { title: `Dzień ${g.night}`, html: h, bar: w ? [['after', go, false, 'alt'], ['end', 'Koniec gry']] : [['after', go]] }
    },
    dzien: () => {
      const e = g.eff
      return {
        title: `Dzień ${g.night}`,
        html: (e.nodebate ? '<h1>Bez obrad</h1>' + read('Na miasto pada cisza. Dziś nikt nie rozmawia, od razu głosujemy.') : '<h1>Obrady miasta</h1>' + read('Zaczynają się obrady miasta. Kogo podejrzewacie?') + clock(tm('obrady'))) +
          effects() + note(`Żyje ${alive().length}, w tym ${mafia().length} z mafii.`) +
          e.word.filter((x) => !P(x).alive).map((x) => `<button class="big alt" data-a="word" data-v="${x}">Ostatnie słowo: ${esc(N(x))}</button>`).join('') +
          (g.deck.Rewolwerowiec ? '<button class="big alt" data-a="shoot">Rewolwerowiec strzela</button>' : '') +
          '<button class="big alt" data-a="maf">Sprawdź mafię</button>',
        bar: [e.nodebate ? ['vote', 'Głosowanie'] : ['accuse', 'Koniec obrad']],
      }
    },
    oskarzeni: () => ({
      title: `Dzień ${g.night}`,
      html: '<h1>Kto jest oskarżony?</h1>' + read('Koniec obrad. Oskarżeni mają teraz czas na obronę.') + note('Zaznacz wszystkich oskarżonych, w kolejności obrony.') + tiles(alive(), [], (p) => sel.includes(p.id) ? `${sel.indexOf(p.id) + 1}.` : ''),
      bar: sel.length ? [['defend', 'Zacznij obronę']] : [['vote', 'Nikt, od razu głosowanie', false, 'alt']],
    }),
    obrona: () => {
      const p = P(g.accused[g.d]), last = g.d === g.accused.length - 1
      return {
        title: `Obrona ${g.d + 1} z ${g.accused.length}`,
        html: `<h1>${esc(p.name)}</h1>` + read(`${esc(p.name)}, masz ${tm('obrona')} sekund na obronę.`) + (g.eff.mute === p.id ? fake('Ta osoba jest nawiedzona i dziś nie mówi. Może bronić się na migi.') : '') + clock(tm('obrona')),
        bar: [['nextDef', last ? 'Głosowanie' : `Następna osoba: ${esc(N(g.accused[g.d + 1]))}`]],
      }
    },
    slowo: () => ({ title: `Dzień ${g.night}`, html: `<h1>Ostatnie słowo: ${esc(N(g.word))}</h1>` + read(`Cisza! ${esc(N(g.word))} przemawia zza grobu. Ma piętnaście sekund.`) + clock(15), bar: [['wordDone', 'Wróć do dnia']] }),
    strzal: () => ({
      title: 'Strzał',
      html: '<h1>Kto strzela?</h1>' + note(sel.length ? `Strzela <b>${esc(N(sel[0]))}</b>. ${sel.length > 1 ? `Cel: <b>${esc(N(sel[1]))}</b>.` : 'Teraz stuknij cel.'}` : 'Stuknij osobę, która strzela, a potem jej cel. Strzelać może też ktoś, kto tylko udaje Rewolwerowca.') + tiles(alive(), [], (p) => p.id === sel[0] ? 'strzela' : p.id === sel[1] ? 'cel' : ''),
      bar: [['shootBack', 'Anuluj', false, 'alt'], ['shootDone', 'Strzał', sel.length !== 2]],
    }),
    glos: () => {
      const list = g.accused.length ? g.accused.map(P).filter((p) => p.alive) : alive()
      return { title: `Dzień ${g.night}`, html: '<h1>Głosowanie</h1>' + read(`Głosujemy po kolei. Nikt nie rozmawia, tylko oddaje głos.${g.first ? `<br>Zaczyna ${esc(N(g.first))}, potem dalej w prawo.` : ''}`) + effects(true) + '<h2>Kogo wyrzuca miasto?</h2>' + tiles(list), bar: sel.length ? [['voteDone', 'Wyrzuć']] : [['voteDone', 'Nikogo', false, 'alt']] }
    },
    koniec: () => ({ title: 'Koniec gry', html: `<h1>${winner() || 'Koniec gry'}</h1>` + who(), bar: [['home', 'Na początek']] }),
  }
  return T[S.screen]()
}
// Skutki kart i nawiedzenia na dziś
function effects(vote) {
  const e = G().eff, li = [], add = (ids, t, ghost) => { const l = ids.map(P).filter((p) => p.alive !== !!ghost); if (l.length) li.push(`<li><b>${esc(names(l))}</b><span>${t}</span></li>`) }
  if (e.mute && !vote) add([e.mute], 'nie mówi (nawiedzenie)')
  add(e.curse, 'nie głosuje'); add(e.dbl, 'głos liczy się za dwa'); add(e.ghostVote, 'duch, dziś głosuje', true)
  if (e.pardon) li.push('<li><b>Ułaskawienie</b><span>zadziała samo</span></li>')
  return li.length ? `<div class="note"><ul style="margin:0">${li.join('')}</ul></div>` : ''
}
const roleName = (p) => (p.role || 'nie zaznaczono') + (G().pair && G().pair.includes(p.id) ? ', Kochanek' : '')
function who(edit) {
  return `<ul>${G().ps.map((p) => `<li><span><b class="${isMaf(p) ? 'maf' : ''}">${esc(p.name)}</b>${p.alive ? '' : ' <span class="dim">(duch)</span>'}${p.shield ? ' <span class="gold">(tarcza)</span>' : ''}<br><span class="dim">${roleName(p)}</span></span>${edit ? `<button class="link" data-a="fix" data-v="${p.id}">Popraw</button>` : ''}</li>`).join('')}</ul>`
}
function overlay() {
  if (view === 'maf') return { title: 'Mafia', html: '<h1>Mafia</h1>' + mafiaList(), bar: [['close', 'Zamknij']] }
  if (view === 'times') {
    const row = (k, t, d) => `<h2>${t}</h2><div class="num"><button data-a="time1" data-v="${k}:-${d}" aria-label="Krócej">−</button><strong style="font-size:38px">${mmss(tm(k))}</strong><button data-a="time1" data-v="${k}:${d}" aria-label="Dłużej">+</button></div>`
    return { title: 'Limity czasu', html: '<h1>Limity czasu</h1>' + row('obrady', 'Obrady miasta', 30) + row('obrona', 'Obrona jednej osoby', 5) + row('duchy', 'Runda zaświatów', 30), bar: [['close', 'Gotowe']] }
  }
  if (view === 'kto') return { title: 'Kto jest kim', html: who(true) + '<button class="big alt" data-a="menu">Strona główna</button>', bar: [['close', 'Zamknij']] }
  if (view === 'edit') return { title: 'Lista graczy', html: `<h1>Gracze</h1><ul>${S.players.map((p) => `<li><span><b>${esc(p.name)}</b><br><span class="dim">${esc(p.real)}, ${p.sex === 'K' ? 'kobieta' : 'mężczyzna'}</span></span><button class="link" data-a="edit" data-v="${p.id}">Zmień</button></li>`).join('')}</ul><button class="big alt" data-a="edit" data-v="0">Dodaj gracza</button>`, bar: [['close', 'Gotowe']] }
  if (view.edit !== undefined) {
    const p = S.players.find((x) => x.id === view.edit) || { name: '', real: '', sex: 'M' }
    return { title: 'Gracz', html: `<h1>${view.edit ? 'Zmień gracza' : 'Nowy gracz'}</h1><label>Ksywka<input id="f-name" value="${esc(p.name)}" autocomplete="off"></label><label>Prawdziwe imię (do karty Imię Dona)<input id="f-real" value="${esc(p.real)}" autocomplete="off"></label><label>Płeć (do karty Płeć)<select id="f-sex"><option value="K"${p.sex === 'K' ? ' selected' : ''}>kobieta</option><option value="M"${p.sex === 'M' ? ' selected' : ''}>mężczyzna</option></select></label>` + (view.edit ? '<button class="link" data-a="del">Usuń z listy</button>' : ''), bar: [['people', 'Anuluj', false, 'alt'], ['saveP', 'Zapisz']] }
  }
  const p = P(view.fix), roles = ['Mieszkaniec', 'Don', 'Mafioso', 'Medium', 'Ksiądz', 'Lekarz', 'Detektyw', 'Myśliwy', 'Twardziel', 'Anioł', 'Rewolwerowiec', 'Błazen']
  return { title: 'Poprawka', html: `<h1>${esc(p.name)}</h1><label>Postać<select id="f-role"><option value="">nie zaznaczono</option>${roles.map((r) => `<option${p.role === r ? ' selected' : ''}>${r}</option>`).join('')}</select></label><label>Stan<select id="f-alive"><option value="1">żyje</option><option value=""${p.alive ? '' : ' selected'}>duch</option></select></label><label>Tarcza<select id="f-shield"><option value="">nie ma</option><option value="1"${p.shield ? ' selected' : ''}>ma</option></select></label>`, bar: [['who', 'Anuluj', false, 'alt'], ['saveFix', 'Zapisz']] }
}

// ---------- rysowanie ----------
const app = document.getElementById('app')
const INGAME = ['noc', 'karta', 'wynik', 'dzien', 'slowo', 'oskarzeni', 'obrona', 'strzal', 'glos', 'koniec']
function render(top = true) {
  const v = view ? overlay() : screen(), game = INGAME.includes(S.screen) && !view
  const head = S.screen === 'start' && !view ? '' : `<div class="top">${view ? '' : `<button data-a="back"${S.hist.length ? '' : ' disabled'}>Cofnij</button>`}<span>${v.title || ''}</span>${game ? '<button data-a="who">Kto jest kim</button>' : ''}</div>`
  app.innerHTML = head + `<main>${v.html}</main>` + (v.bar ? `<div class="bar">${v.bar.map(([a, t, off, cls, val]) => `<button data-a="${a}" class="${cls || ''}" data-v="${val || ''}"${off ? ' disabled' : ''}>${t}</button>`).join('')}</div>` : '')
  if (top) window.scrollTo(0, 0)
  save()
}
function tick() {
  if (!timer) return
  timer.left--
  const el = document.getElementById('timer')
  if (timer.left <= 0) { timer.left = 0; timer.on = false; clearInterval(timer.h); if (navigator.vibrate) navigator.vibrate([300, 150, 300]) }
  if (el) { el.querySelector('strong').textContent = mmss(timer.left); el.classList.toggle('end', timer.left === 0); if (!timer.on) el.querySelector('button').textContent = 'Start' }
}
function move(fn) { snap(); fn(); sel = []; stopTimer(); render() }

const A = {
  resume: () => { S.screen = S.back || 'noc'; render() },
  new: () => {
    if (G() && S.back && S.back !== 'koniec' && !confirm('Trwająca gra zostanie skasowana. Zacząć nową?')) return
    S.game = null; S.hist = []; S.back = null; S.screen = 'start'; move(() => { S.screen = 'gracze' })
  },
  people: () => { view = 'edit'; render() },
  edit: (v) => { view = { edit: +v }; render() },
  saveP: () => {
    const name = val('f-name'), real = val('f-real') || name, sex = val('f-sex')
    if (!name) return document.getElementById('f-name').focus()
    if (view.edit) Object.assign(S.players.find((p) => p.id === view.edit), { name, real, sex })
    else S.players.push({ id: Math.max(0, ...S.players.map((p) => p.id)) + 1, name, real, sex, plays: true })
    view = 'edit'; render()
  },
  del: () => { if (confirm('Usunąć gracza z listy?')) { S.players = S.players.filter((p) => p.id !== view.edit); view = 'edit'; render() } },
  close: () => { view = null; render() },
  who: () => { view = 'kto'; render() },
  fix: (v) => { view = { fix: +v }; render() },
  saveFix: () => {
    snap()
    const p = P(view.fix)
    p.role = val('f-role') || null; if (p.role === 'Don') G().don = p.id; p.alive = !!val('f-alive'); p.shield = !!val('f-shield')
    sel = []; view = 'kto'; render()
  },
  menu: () => { view = null; S.back = S.screen; S.screen = 'start'; render() },
  home: () => { S.back = 'koniec'; S.screen = 'start'; render() },
  back: () => { if (!S.hist.length) return; Object.assign(S, JSON.parse(S.hist.pop())); sel = []; stopTimer(); render() },
  count: (v) => { S.count = Math.min(MAX, Math.max(MIN, S.count + +v)); render(false) },
  plays: (v) => { const p = S.players.find((x) => x.id === +v); p.plays = !p.plays; render(false) },
  toDeck: () => move(() => { S.screen = 'talia' }),
  begin: () => move(() => {
    S.game = { deck: deck(S.count), ps: S.players.filter((p) => p.plays).map(({ id, name, real, sex }) => ({ id, name, real, sex, role: null, alive: true, shield: false, tough: false })), lovers: null, pair: null, night: 0, i: 0, deaths: 0, last: {}, q: [], res: null, eff: null, shot: false }
    startNight(); wake()
  }),
  tile: (v) => {
    const id = +v, i = sel.indexOf(id)
    const c = S.screen === 'karta' ? cardView(G().card) : null
    const max = S.screen === 'noc' ? step(nightSteps()[G().i]).need : S.screen === 'strzal' ? 2 : S.screen === 'oskarzeni' ? 99 : c ? c.max || c.need : 1
    if (i >= 0) sel.splice(i, 1)
    else if (max === 1) sel = [id]
    else if (sel.length < max) sel.push(id)
    render(false)
  },
  next: () => move(() => {
    const g = G(), steps = nightSteps()
    step(steps[g.i]).go()
    if (steps[g.i] === 'kochankowie') g.pair = [...g.lovers]
    if (g.i < steps.length - 1) { g.i++; return }
    morning()
  }),
  cards: () => move(() => { S.screen = 'karta'; G().card = null; G().keep = sel }),
  card: (v) => { G().card = v; sel = []; stopTimer(); render() },
  cardBack: () => { S.hist.pop(); S.screen = 'noc'; sel = G().keep || []; render() },
  cardDone: () => { const g = G(), c = cardView(g.card); if (c.go) c.go(); g.n.played.push(g.card); g.card = null; S.screen = 'noc'; sel = g.keep || []; stopTimer(); render() },
  hunt: () => move(() => { G().q.shift(); if (sel.length) die(sel[0], 'mysliwy') }),
  angel: (v) => move(() => { G().q.shift(); if (sel.length && v) revive(sel[0], v) }),
  after: () => move(() => { if (G().res.from === 'glos') startNight(); else S.screen = 'dzien' }),
  end: () => move(() => { S.screen = 'koniec' }),
  word: (v) => move(() => { G().word = +v; G().eff.word = G().eff.word.filter((x) => x !== +v); S.screen = 'slowo' }),
  wordDone: () => move(() => { S.screen = 'dzien' }),
  shoot: () => move(() => { S.screen = 'strzal' }),
  shootBack: () => { S.hist.pop(); S.screen = 'dzien'; sel = []; render() },
  shootDone: () => move(() => {
    const g = G(), [a, b] = sel
    g.res = newRes('strzal'); g.res.msg = 'Nic się nie dzieje.'
    if (P(a).role !== 'Rewolwerowiec') g.res.notes.push(`${N(a)} nie jest Rewolwerowcem, to blef.`)
    else if (g.shot) g.res.notes.push(`${N(a)} już raz strzelał(a), drugi strzał nie działa.`)
    else { g.shot = true; if (isMaf(P(b))) die(b, 'strzal'); else g.res.notes.push(`Pudło: ${N(b)} nie jest z mafii.`) }
    S.screen = 'wynik'
  }),
  accuse: () => move(() => { S.screen = 'oskarzeni' }),
  defend: () => move(() => { G().accused = [...sel]; G().d = 0; S.screen = 'obrona' }),
  nextDef: () => move(() => { const g = G(); if (g.d < g.accused.length - 1) g.d++; else startVote() }),
  vote: () => move(() => { G().accused = []; startVote() }),
  maf: () => { view = 'maf'; render() },
  times: () => { view = 'times'; render() },
  time1: (v) => { const [k, d] = v.split(':'), min = k === 'obrona' ? 5 : 30; S.times = { ...TIMES, ...S.times }; S.times[k] = Math.max(min, S.times[k] + +d); render(false) },
  voteDone: () => move(() => {
    const g = G(), id = sel[0]
    g.res = newRes('glos'); g.res.msg = id ? `${N(id)} przeżywa. Nikt nie ginie.` : 'Miasto nikogo nie wyrzuca.'
    if (id) {
      if (g.eff.pardon && !isMaf(P(id)) && P(id).role !== 'Błazen') g.res.notes.push(`${N(id)} przeżywa dzięki karcie Ułaskawienie.`)
      else die(id, 'miasto')
    }
    S.screen = 'wynik'
  }),
  time: () => {
    if (timer.on) { timer.on = false; clearInterval(timer.h) } else { if (!timer.left) timer.left = timer.total; timer.on = true; timer.h = setInterval(tick, 1000) }
    render(false)
  },
  reset: () => { clearInterval(timer.h); timer.on = false; timer.left = timer.total; render(false) },
}
const val = (id) => document.getElementById(id).value.trim()
app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]')
  if (b && !b.disabled) A[b.dataset.a](b.dataset.v)
})

// ekran nie gaśnie w trakcie gry
let lock = null
async function wake() { try { if (G() && 'wakeLock' in navigator) lock = await navigator.wakeLock.request('screen') } catch { lock = null } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake() })
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {})
wake()
render()
