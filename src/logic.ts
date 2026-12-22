// Game rules, as pure functions over the shared event log. No I/O here.

export type Role = 'Dom' | 'Switch' | 'Sub'

export type TaskOpt = { text: string; url?: string }
type Base = { id: string; by: string; at: string; day: string }
export type Ev = Base &
  (
    | { type: 'question'; text: string }
    | { type: 'answer'; text: string }
    | { type: 'chat'; text: string }
    | { type: 'moodRequest'; role: Role }
    | { type: 'mood'; req: string; role: Role; envie: number; temps: number }
    // opts: 2 or 3 tasks to choose from, or one with a web link. `text` stays a readable summary for older versions.
    | { type: 'task'; req: string; text: string; opts?: TaskOpt[] }
    | { type: 'choice'; req: string; pick: number } // the receiver's pick among opts (index)
    | { type: 'done'; req: string; plu: number; pendant: number; apres: number; comment: string }
    | { type: 'safeword' }
    | { type: 'tokenUse' }
    | { type: 'sign'; path: string }
    | { type: 'unlink' }
    | { type: 'reset' } // secret test tool: wipes the day's game on both phones
  )
export type EvOf<T extends Ev['type']> = Extract<Ev, { type: T }>
export type NewEv = Ev extends infer E ? (E extends Ev ? Omit<E, keyof Base> : never) : never

const pad = (n: number) => String(n).padStart(2, '0')
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

const of = <T extends Ev['type']>(events: Ev[], type: T, day?: string) =>
  events.filter((e): e is EvOf<T> => e.type === type && (!day || e.day === day))

// Deterministic: both phones show the same bank question without talking.
export function bankIndex(seed: string, day: string, size: number) {
  let h = 2166136261
  for (const c of seed + day) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return (h >>> 0) % size
}

export function questionOfDay(events: Ev[], seed: string, day: string, bank: string[]) {
  const own = of(events, 'question', day).sort((a, b) => a.at.localeCompare(b.at)).pop()
  return own ? { text: own.text, custom: true } : { text: bank[bankIndex(seed, day, bank.length)], custom: false }
}

// Drops the day's game events older than a reset of that day, so resent links cannot bring them back.
const DAILY = new Set<Ev['type']>(['question', 'answer', 'chat', 'moodRequest', 'mood', 'task', 'choice', 'done', 'safeword'])
export const prune = (events: Ev[]) => {
  const resets = events.filter((e) => e.type === 'reset')
  return events.filter((e) => !DAILY.has(e.type) || !resets.some((r) => r.day === e.day && e.at < r.at))
}

export const safeworded = (events: Ev[], day: string) => of(events, 'safeword', day).length > 0

export type LoopStatus = 'mood' | 'tache' | 'encours' | 'fait' | 'nonrealisee' | 'safeword' | 'sanstache'
export type Loop = {
  req: EvOf<'moodRequest'>
  mood?: EvOf<'mood'>
  task?: EvOf<'task'>
  choice?: EvOf<'choice'>
  done?: EvOf<'done'>
  status: LoopStatus
}

// The tasks proposed in a loop (a task from an older version is a single one).
export const taskOpts = (t: EvOf<'task'>): TaskOpt[] => (Array.isArray(t.opts) && t.opts.length ? t.opts : [{ text: t.text }])
// The one that counts: the only one, or the receiver's choice (undefined until made).
export function picked(l: Loop) {
  const n = l.task ? taskOpts(l.task).length : 0
  if (n === 1) return 0
  const p = l.choice?.pick
  return typeof p === 'number' && Number.isInteger(p) && p >= 0 && p < n ? p : undefined
}
// What an older version shows instead of opts.
export const taskSummary = (opts: TaskOpt[]) =>
  opts.map((o, i) => (opts.length > 1 ? `${i + 1}) ` : '') + o.text + (o.url ? `\n${o.url}` : '')).join('\n\n')

// A task only follows when roles complement each other (two Dom or two Sub: mood only).
export const taskAllowed = (giver: Role, receiver: Role) => !(giver === receiver && giver !== 'Switch')

export function loops(events: Ev[], today: string): Loop[] {
  return of(events, 'moodRequest').map((req) => {
    const mood = of(events, 'mood').find((e) => e.req === req.id)
    const task = of(events, 'task').find((e) => e.req === req.id)
    const choice = of(events, 'choice').find((e) => e.req === req.id && e.by !== req.by)
    const done = of(events, 'done').find((e) => e.req === req.id)
    const sw = safeworded(events, req.day)
    const status: LoopStatus = done
      ? 'fait'
      : sw
        ? 'safeword'
        : !mood
          ? 'mood'
          : !taskAllowed(req.role, mood.role)
            ? 'sanstache'
            : !task
              ? 'tache'
              : req.day < today
                ? 'nonrealisee'
                : 'encours'
    return { req, mood, task, choice, done, status }
  })
}

// One mood request per day per couple; two Switch may each make one.
export function canRequestMood(events: Ev[], me: string, myRole: Role, partnerRole: Role | undefined, day: string) {
  if (safeworded(events, day)) return false
  if (myRole === 'Sub' && partnerRole !== 'Sub') return false
  const today = of(events, 'moodRequest', day)
  if (today.some((e) => e.by === me)) return false
  return today.length === 0 || (myRole === 'Switch' && today.every((e) => e.role === 'Switch'))
}

// Tokens owed by `who`: every task they let expire, minus those the giver struck off.
export function tokens(events: Ev[], who: string, today: string) {
  const missed = loops(events, today).filter((l) => l.status === 'nonrealisee' && l.req.by !== who).length
  const used = of(events, 'tokenUse').filter((e) => e.by !== who).length
  return Math.max(0, missed - used)
}

export function contractLine(me: string, them: string, mine: Role, theirs: Role = 'Switch') {
  if (mine === theirs) {
    if (mine === 'Dom') return `Moi, ${me}, défie ${them} de me faire plier.`
    if (mine === 'Sub') return `Moi, ${me}, m'abandonne avec ${them} à qui voudra de nous.`
    return `Moi, ${me}, déclare vouloir me pervertir avec ${them}.`
  }
  const submits = mine === 'Sub' || theirs === 'Dom'
  return submits ? `Moi, ${me}, appartiens à ${them}.` : `Moi, ${me}, prends possession de ${them}.`
}

export const signatures = (events: Ev[]) => of(events, 'sign')

export const ENVIE = [
  'Juste une caresse, pas plus',
  'Ça commence à me chauffer entre les cuisses',
  "Je suis trempé·e / raide, j'en veux",
  'Je suis ta chose, utilise‑moi sans retenue',
]
export const TEMPS = [
  'Un coup rapide, quelques secondes',
  'Une petite pause salace',
  "J'ai du temps, prends le temps de me dresser",
  'Tout mon temps est à toi, use et abuse de moi',
]

// "Envie 3/4 · <label>", "Temps 2/4 · <label>"
export const moodParts = (m: { envie: number; temps: number }) => [
  `Envie ${m.envie}/4 · ${ENVIE[m.envie - 1] ?? ''}`,
  `Temps ${m.temps}/4 · ${TEMPS[m.temps - 1] ?? ''}`,
]

// Web links: http(s) only, parsed by the browser. Anything else (javascript:, data:…) is never a link.
export function safeUrl(s: string) {
  try {
    const u = new URL(s)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u : undefined
  } catch {
    return undefined
  }
}
// Known tracking parameters, dropped at sending. The rest of the address is kept as typed.
const TRACKERS = /^(utm_.*|fbclid|gclid|dclid|gbraid|wbraid|msclkid|yclid|twclid|ttclid|igsh|igshid|si|mc_cid|mc_eid|_hsenc|_hsmi|mkt_tok|li_fat_id|ref_src)$/i
const paramName = (p: string) => {
  try {
    return decodeURIComponent(p.split('=')[0])
  } catch {
    return p
  }
}
// "site.fr/x" is taken as https. Undefined if it is not a web address.
export function cleanUrl(input: string) {
  const s = input.trim()
  const u = safeUrl(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`)
  if (!u || !u.hostname.includes('.')) return undefined
  const kept = u.search.slice(1).split('&').filter((p) => p && !TRACKERS.test(paramName(p)))
  u.search = kept.length ? `?${kept.join('&')}` : ''
  return u.href
}
// Links inside free text (chat, task), without the punctuation that may follow them.
export const URL_RE = /https?:\/\/[^\s<>"«»]*[^\s<>"«».,;:!?)\]'’]/gi
export const cleanLinks = (text: string) => text.replace(URL_RE, (m) => cleanUrl(m) ?? m)

// Partner news worth a pop-up, most actionable first. Only one is ever shown at a time.
const ALERTS = ['safeword', 'moodRequest', 'task', 'choice', 'mood', 'done', 'tokenUse', 'question', 'answer', 'sign', 'chat'] as const
export type AlertKind = (typeof ALERTS)[number]
export type Alert = { kind: AlertKind; ev: Ev; status?: LoopStatus }

// With `fresh` (events just received): the best of them. Without: only what still waits for me (after a PIN unlock).
export function alertFor(events: Ev[], me: string, today: string, fresh?: Ev[]): Alert | undefined {
  const ls = loops(events, today)
  const statusOf = (e: Ev) => ls.find((l) => l.req.id === ('req' in e ? e.req : e.id))?.status
  const live = (e: Ev) => {
    const s = statusOf(e)
    if (e.type === 'moodRequest') return s === 'mood'
    if (e.type === 'task') return s === 'encours'
    if (e.type === 'choice') return !!fresh && s === 'encours'
    if (e.type === 'mood') return s === 'tache' || (!!fresh && s === 'sanstache')
    return !!fresh && (e.type !== 'safeword' || e.day === today)
  }
  const rank = (e: Ev) => ALERTS.indexOf(e.type as AlertKind)
  const best = (fresh ?? events)
    .filter((e) => e.by !== me && rank(e) >= 0 && live(e))
    .sort((a, b) => rank(a) - rank(b) || b.at.localeCompare(a.at))[0]
  return best && { kind: best.type as AlertKind, ev: best, status: statusOf(best) }
}
