import { useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from 'react'
import type { Ctx } from './App'
import { Logo } from './App'
import { QUESTIONS } from './questions'
import {
  ENVIE,
  TEMPS,
  URL_RE,
  canRequestMood,
  cleanLinks,
  cleanUrl,
  contractLine,
  loops,
  moodParts,
  picked,
  questionOfDay,
  safeUrl,
  safeworded,
  signatures,
  taskOpts,
  taskSummary,
  tokens,
  type Ev,
  type Loop,
  type TaskOpt,
} from './logic'

const seedOf = (ctx: Ctx) => [ctx.state.me.id, ctx.state.partner!.id].sort().join('|')
const fmtDay = (day: string) => new Date(day + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
const byAt = (a: Ev, b: Ev) => a.at.localeCompare(b.at)

// Leather strap with 4 eyelets, filled in red latex up to a heart-padlock cursor.
function Slider(props: { label: string; value: number; onChange: (n: number) => void; levels?: string[] }) {
  return (
    <label className="slider" data-level={props.value}>
      <span>{props.label}</span>
      <div className="track" style={{ '--p': (props.value - 1) / 3 } as CSSProperties}>
        <i className="fill" />
        {[0, 1, 2, 3].map((k) => (
          <b key={k} className={k < props.value ? 'eyelet on' : 'eyelet'} style={{ '--k': k / 3 } as CSSProperties} />
        ))}
        <input type="range" min={1} max={4} step={1} value={props.value} onChange={(e) => props.onChange(+e.target.value)} />
      </div>
      <em key={props.value}>{props.levels ? props.levels[props.value - 1] : `${props.value} / 4`}</em>
    </label>
  )
}

function TextBox(props: { placeholder: string; max: number; cta: string; onSend: (t: string) => void; rows?: number }) {
  const [text, setText] = useState('')
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        if (!text.trim()) return
        props.onSend(text.trim())
        setText('')
      }}
    >
      <textarea className="input" rows={props.rows ?? 3} maxLength={props.max} placeholder={props.placeholder} value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn" disabled={!text.trim()}>{props.cta}</button>
    </form>
  )
}

// A web link: plain text, the site's name shown, opened outside the app, nothing fetched beforehand.
function WebLink({ url }: { url: string }) {
  const u = safeUrl(url)
  if (!u) return <>{url}</>
  return (
    <a className="weblink" href={u.href} title={u.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
      {u.hostname.replace(/^www\./, '')}
      <span aria-hidden> ↗</span>
    </a>
  )
}

// Free text with its web links made tappable (React escapes the rest: no HTML gets through).
function Linked({ text }: { text: string }) {
  const out: (string | JSX.Element)[] = []
  let last = 0
  for (const m of text.matchAll(URL_RE)) {
    out.push(text.slice(last, m.index), <WebLink key={m.index} url={m[0]} />)
    last = m.index! + m[0].length
  }
  out.push(text.slice(last))
  return <>{out}</>
}

const Opt = ({ o }: { o: TaskOpt }) => (
  <>
    <Linked text={o.text} />
    {o.url && (
      <span className="optlink">
        <WebLink url={o.url} />
      </span>
    )}
  </>
)

/* ---------- Question du jour ---------- */

export function QuestionTab({ ctx }: { ctx: Ctx }) {
  const { state, today, act } = ctx
  const partner = state.partner!
  const [own, setOwn] = useState(false)
  const q = questionOfDay(state.events, seedOf(ctx), today, QUESTIONS)
  const day = state.events.filter((e) => e.day === today)
  const mine = day.find((e) => e.type === 'answer' && e.by === state.me.id)
  const theirs = day.find((e) => e.type === 'answer' && e.by === partner.id)
  const chat = day.filter((e) => e.type === 'chat').sort(byAt)

  return (
    <div className="stack wide-stack">
      <div className="card question">
        <p className="kicker">{q.custom ? 'Votre question' : 'Question de la banque'}</p>
        <p className="q">{q.text}</p>
        {!mine && !theirs && !own && (
          <button className="ghost small" onClick={() => setOwn(true)}>J'ai ma question</button>
        )}
      </div>
      {own && !mine && (
        <TextBox
          placeholder="Ta question pour aujourd'hui"
          max={200}
          cta="Poser cette question"
          onSend={(text) => {
            act({ type: 'question', text })
            setOwn(false)
          }}
        />
      )}

      {mine ? (
        <div className="card">
          <p className="kicker">Ta réponse</p>
          <p>{'text' in mine && mine.text}</p>
        </div>
      ) : (
        <TextBox placeholder="Ta réponse (courte)" max={280} cta="Répondre" onSend={(text) => act({ type: 'answer', text })} />
      )}

      <div className="card">
        <p className="kicker">Réponse de {partner.pseudo}</p>
        {!theirs ? (
          <p className="muted">Pas encore reçue.</p>
        ) : mine ? (
          <p>{'text' in theirs && theirs.text}</p>
        ) : (
          <p className="muted veiled">{partner.pseudo} a répondu. Réponds pour découvrir.</p>
        )}
      </div>

      {mine && (
        <div className="card chat">
          <p className="kicker">Messagerie du jour</p>
          {chat.map((m) => (
            <p key={m.id} className={m.by === state.me.id ? 'bubble me' : 'bubble'}>
              {'text' in m && <Linked text={m.text} />}
            </p>
          ))}
          <TextBox placeholder="Écris…" max={1000} cta="Ajouter" rows={2} onSend={(text) => act({ type: 'chat', text: cleanLinks(text) })} />
          <p className="hint left">Tes messages partent quand tu appuies sur « Envoyer ».</p>
        </div>
      )}
    </div>
  )
}

/* ---------- Tâche du jour ---------- */

export function TaskTab({ ctx }: { ctx: Ctx }) {
  const { state, today, role, partnerRole, act } = ctx
  const todays = loops(state.events, today).filter((l) => l.req.day === today)
  const stopped = safeworded(state.events, today)

  return (
    <div className="stack wide-stack">
      {stopped && (
        <div className="card arch sober">
          <p className="script">Safeword</p>
          <p>Le jeu s'arrête pour aujourd'hui. Prenez le temps d'en parler : la question du jour et sa messagerie restent ouvertes.</p>
        </div>
      )}
      {todays.map((l) => (
        <LoopCard key={l.req.id} loop={l} ctx={ctx} />
      ))}
      {canRequestMood(state.events, state.me.id, role, partnerRole, today) && (
        <div className="card arch">
          <p>Envie de savoir où en est {state.partner!.pseudo} ?</p>
          <button className="btn" onClick={() => act({ type: 'moodRequest', role })}>Demander ton mood</button>
        </div>
      )}
      {!stopped && todays.length === 0 && !canRequestMood(state.events, state.me.id, role, partnerRole, today) && (
        <div className="card arch">
          <p>Patience… {state.partner!.pseudo} viendra te demander dans quel état tu es. Quand ça lui chantera.</p>
        </div>
      )}
      {/* The safeword refuses a task: only once one has actually been received. */}
      {!stopped && todays.some((l) => l.req.by !== state.me.id && l.status === 'encours') && <Safeword act={act} />}
    </div>
  )
}

function Safeword({ act }: { act: Ctx['act'] }) {
  const [armed, setArmed] = useState(false)
  return armed ? (
    <button className="btn panic" onClick={() => act({ type: 'safeword' })}>Prononcer le safeword (fin du jeu aujourd'hui)</button>
  ) : (
    <button className="ghost wide danger" onClick={() => setArmed(true)}>Safeword</button>
  )
}

// "Envie 3/4 · <label>" then "Temps 2/4 · <label>", one per line.
const MoodLines = ({ m }: { m: { envie: number; temps: number } }) => (
  <>
    {moodParts(m).map((line) => {
      const [score, label] = line.split(' · ')
      return (
        <p key={score} className="moodline">
          <strong>{score}</strong> · {label}
        </p>
      )
    })}
  </>
)

// The proposed tasks. With several: the chosen one marked, the others kept, faded.
function TaskView({ l, only, cls = 'q' }: { l: Loop; only?: boolean; cls?: string }) {
  const opts = taskOpts(l.task!)
  const p = picked(l)
  if (opts.length === 1 || (only && p !== undefined))
    return (
      <p className={cls}>
        <Opt o={opts[p ?? 0]} />
      </p>
    )
  return (
    <>
      <ol className="opts">
        {opts.map((o, i) => (
          <li key={i} className={p === undefined ? '' : i === p ? 'picked' : 'dropped'}>
            <Opt o={o} />
            {i === p && <em className="mark">Choisie</em>}
          </li>
        ))}
      </ol>
      {p === undefined && l.status !== 'encours' && <p className="muted small-note">Aucune choisie.</p>}
    </>
  )
}

// One to three tasks, each with an optional web link. Several: the receiver keeps one.
function TaskComposer({ them, onSend }: { them: string; onSend: (opts: TaskOpt[]) => void }) {
  const [opts, setOpts] = useState<TaskOpt[]>([{ text: '', url: '' }])
  const [error, setError] = useState('')
  const set = (i: number, o: Partial<TaskOpt>) => setOpts(opts.map((x, k) => (k === i ? { ...x, ...o } : x)))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const out: TaskOpt[] = []
    for (const [i, o] of opts.entries()) {
      const url = o.url?.trim() ? cleanUrl(o.url) : undefined
      if (o.url?.trim() && !url) return setError(`Lien de la tâche ${i + 1} refusé : seulement une adresse web (https://…).`)
      out.push({ text: cleanLinks(o.text.trim()), ...(url && { url }) })
    }
    onSend(out)
  }
  return (
    <form className="stack" noValidate onSubmit={submit}>
      {opts.map((o, i) => (
        <div key={i} className="stack-in compose">
          {opts.length > 1 && (
            <div className="row">
              <p className="kicker">Tâche {i + 1}</p>
              <button type="button" className="ghost small" onClick={() => (setOpts(opts.filter((_, k) => k !== i)), setError(''))}>
                Retirer
              </button>
            </div>
          )}
          <textarea
            className="input"
            rows={opts.length > 1 ? 3 : 4}
            maxLength={1000}
            aria-label={`Tâche ${i + 1}`}
            placeholder={i ? 'Une autre tâche possible' : 'Écris la tâche, adaptée à ce mood'}
            value={o.text}
            onChange={(e) => set(i, { text: e.target.value })}
          />
          <input
            className="input"
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            aria-label={`Lien web de la tâche ${i + 1} (facultatif)`}
            placeholder="Lien web (facultatif)"
            value={o.url}
            onChange={(e) => (set(i, { url: e.target.value }), setError(''))}
          />
        </div>
      ))}
      {opts.length < 3 && (
        <button type="button" className="ghost wide" onClick={() => setOpts([...opts, { text: '', url: '' }])}>
          Ajouter une tâche
        </button>
      )}
      {opts.length > 1 && <p className="hint left">{them} n'en gardera qu'une.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={!opts.every((o) => o.text.trim())}>
        {opts.length > 1 ? `Envoyer les ${opts.length} tâches` : 'Envoyer la tâche'}
      </button>
    </form>
  )
}

// The receiver keeps one of the proposed tasks: select, then confirm (it cannot be changed afterwards).
function ChooseTask({ l, them, act }: { l: Loop; them: string; act: Ctx['act'] }) {
  const [sel, setSel] = useState<number>()
  const opts = taskOpts(l.task!)
  return (
    <>
      <div className="card task">
        <p className="kicker">{them} te propose {opts.length} tâches</p>
        <p className="hint left">Choisis-en une. Une seule, et c'est définitif.</p>
        <ol className="opts choose">
          {opts.map((o, i) => (
            <li key={i} className={sel === i ? 'picked' : ''}>
              <Opt o={o} />
              <button className={sel === i ? 'ghost small hot' : 'ghost small'} aria-pressed={sel === i} onClick={() => setSel(i)}>
                {sel === i ? `Tâche ${i + 1} choisie` : `Choisir la tâche ${i + 1}`}
              </button>
            </li>
          ))}
        </ol>
      </div>
      <p className="hint">À réaliser avant minuit, sinon un token punition tombe.</p>
      <button className="btn" disabled={sel === undefined} onClick={() => act({ type: 'choice', req: l.req.id, pick: sel! })}>
        Valider mon choix
      </button>
    </>
  )
}

const statusWord = (l: Loop) => (l.status === 'fait' ? 'faite' : l.status === 'safeword' ? 'safeword' : l.status === 'nonrealisee' ? 'non réalisée' : 'en cours')

// Orders already unveiled since the app opened: the blindfold slides off once per new order, not on every visit.
const unveiled = new Set<string>()

function LoopCard({ loop: l, ctx }: { loop: Loop; ctx: Ctx }) {
  const { state, role, act } = ctx
  const giver = l.req.by === state.me.id
  const them = state.partner!.pseudo
  const [envie, setEnvie] = useState(2)
  const [temps, setTemps] = useState(2)
  const [doing, setDoing] = useState(false)
  const [veiled, setVeiled] = useState<string>()
  // Before paint, so a new order never flashes uncovered.
  useLayoutEffect(() => {
    // Only a live order the receiver now holds: not the list to choose from, not a finished one.
    if (l.task && !giver && l.status === 'encours' && picked(l) !== undefined && !unveiled.has(l.req.id)) {
      unveiled.add(l.req.id)
      setVeiled(l.req.id)
    }
  }, [l.task, l.choice, l.status, giver, l.req.id])
  const [fb, setFb] = useState({ plu: 3, pendant: 3, apres: 3, comment: '' })

  if (l.status === 'mood')
    return giver ? (
      <div className="card arch"><p>Demande envoyée. Tu vas bientôt savoir dans quel état est {them}.</p></div>
    ) : (
      <div className="card stack-in">
        <p className="kicker">{them} demande ton mood</p>
        <Slider label="Envie" value={envie} onChange={setEnvie} levels={ENVIE} />
        <Slider label="Temps disponible" value={temps} onChange={setTemps} levels={TEMPS} />
        <button className="btn" onClick={() => act({ type: 'mood', req: l.req.id, role, envie, temps })}>Valider</button>
      </div>
    )

  const moodCard = l.mood && (
    <div className="card">
      <p className="kicker">Mood de {giver ? them : 'toi'}</p>
      <MoodLines m={l.mood} />
    </div>
  )

  if (l.status === 'sanstache')
    return (
      <>
        {moodCard}
        <div className="card arch"><p>Vous avez le même rôle aujourd'hui : mood partagé, sans tâche. Juste pour se dire où on en est.</p></div>
      </>
    )

  if (l.status === 'tache')
    return giver ? (
      <>
        {moodCard}
        <div className="card">
          <p className="kicker">Ton ordre</p>
          <TaskComposer
            them={them}
            onSend={(opts) =>
              act({ type: 'task', req: l.req.id, text: taskSummary(opts), ...((opts.length > 1 || opts[0].url) && { opts }) })
            }
          />
        </div>
      </>
    ) : (
      <>
        {moodCard}
        <div className="card arch"><p>Ton envie est entre ses mains. {them} prépare ce que tu vas subir…</p></div>
      </>
    )

  const several = !!l.task && taskOpts(l.task).length > 1
  const taskCard = l.task && (
    <div className={veiled === l.req.id ? 'card task veiled' : 'card task'}>
      <p className="kicker">
        {giver ? (several ? `Tâches proposées à ${them}` : `Tâche donnée à ${them}`) : `Ton ordre, signé ${them}`}
      </p>
      <TaskView l={l} only={!giver} />
    </div>
  )

  if (l.status === 'encours') {
    if (giver)
      return (
        <>
          {taskCard}
          <div className="card arch">
            <p>
              {several && picked(l) === undefined
                ? `${them} choisit l'une de tes ${taskOpts(l.task!).length} tâches, puis a jusqu'à la fin du jour pour t'obéir.`
                : several
                  ? `${them} a fait son choix et a jusqu'à la fin du jour pour t'obéir.`
                  : `${them} a jusqu'à la fin du jour pour t'obéir.`}
            </p>
          </div>
        </>
      )
    if (picked(l) === undefined) return <ChooseTask l={l} them={them} act={act} />
    if (!doing)
      return (
        <>
          {taskCard}
          <p className="hint">À réaliser avant minuit, sinon un token punition tombe.</p>
          <button className="btn" onClick={() => setDoing(true)}>Fait</button>
        </>
      )
    return (
      <>
        {taskCard}
        <div className="card stack-in">
          <p className="kicker">Ton ressenti (seul·e {them} le verra)</p>
          <Slider label="La tâche m'a plu" value={fb.plu} onChange={(plu) => setFb({ ...fb, plu })} />
          <Slider label="Comment je me suis senti·e en la faisant" value={fb.pendant} onChange={(pendant) => setFb({ ...fb, pendant })} />
          <Slider label="Comment je me sens après" value={fb.apres} onChange={(apres) => setFb({ ...fb, apres })} />
          <textarea className="input" rows={3} maxLength={1000} placeholder="Commentaire (obligatoire)" value={fb.comment} onChange={(e) => setFb({ ...fb, comment: e.target.value })} />
          <button className="btn" disabled={!fb.comment.trim()} onClick={() => act({ type: 'done', req: l.req.id, ...fb, comment: fb.comment.trim() })}>
            Valider et envoyer
          </button>
        </div>
      </>
    )
  }

  // fait / nonrealisee / safeword
  return (
    <>
      {taskCard}
      <div className="card arch">
        {l.status === 'fait' ? (
          giver && l.done ? (
            <>
              <p className="script">Accomplie</p>
              <p>Plu {l.done.plu}/4 · Pendant {l.done.pendant}/4 · Après {l.done.apres}/4</p>
              <p>« {l.done.comment} »</p>
            </>
          ) : (
            <p>Tâche accomplie. Ton ressenti est parti chez {them}.</p>
          )
        ) : l.status === 'safeword' ? (
          <p>Safeword prononcé.</p>
        ) : (
          <p>Non réalisée.</p>
        )}
      </div>
    </>
  )
}

/* ---------- Contrat ---------- */

const ARTICLES = Array.from({ length: 7 }, (_, i) => `Article ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][i]}`)

export function Contract({ ctx }: { ctx: Ctx }) {
  const { state, role, partnerRole, act } = ctx
  const partner = state.partner!
  const sigs = signatures(state.events)
  const mine = sigs.find((s) => s.by === state.me.id)
  const theirs = sigs.find((s) => s.by === partner.id)

  return (
    <div className="parchment">
      <div className="seal"><Logo size={44} /></div>
      {ARTICLES.map((a) => (
        <p key={a} className="fake" aria-hidden>
          <strong>{a}.</strong> Les parties conviennent par les présentes de se livrer l'une à l'autre selon les termes et usages consentis entre elles.
        </p>
      ))}
      <p className="conclusion">{contractLine(state.profile.pseudo, partner.pseudo, role, partnerRole)}</p>
      <div className="sigs">
        <Signature label={state.profile.pseudo} sig={mine} />
        <Signature label={partner.pseudo} sig={theirs} />
      </div>
      {!mine && <SignPad onDone={(path) => act({ type: 'sign', path })} />}
    </div>
  )
}

function Signature({ label, sig }: { label: string; sig?: Extract<Ev, { type: 'sign' }> }) {
  return (
    <figure>
      {sig ? (
        <svg viewBox="0 0 300 120"><path d={sig.path} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
      ) : (
        <div className="unsigned">en attente</div>
      )}
      <figcaption>
        {label}
        {sig && ` · ${new Date(sig.day + 'T12:00').toLocaleDateString('fr-FR')}`}
      </figcaption>
    </figure>
  )
}

// Finger signature, stored as a small SVG path (fits in a link).
function SignPad({ onDone }: { onDone: (path: string) => void }) {
  const [path, setPath] = useState('')
  const drawing = useRef(false)
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return `${Math.round(((e.clientX - r.left) / r.width) * 300)} ${Math.round(((e.clientY - r.top) / r.height) * 120)}`
  }
  return (
    <div className="stack-in">
      <p className="kicker">Signe au doigt</p>
      <svg
        className="pad"
        viewBox="0 0 300 120"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drawing.current = true
          const at = point(e)
          setPath((p) => `${p}M${at}`)
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return
          const at = point(e)
          setPath((p) => `${p}L${at}`)
        }}
        onPointerUp={() => (drawing.current = false)}
      >
        <path d={path} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="row">
        <button className="ghost" onClick={() => setPath('')}>Effacer</button>
        <button className="btn" disabled={path.length < 20} onClick={() => onDone(path)}>Signer pour toujours</button>
      </div>
    </div>
  )
}

/* ---------- Historique ---------- */

export function History({ ctx }: { ctx: Ctx }) {
  const { state, today, act } = ctx
  const partner = state.partner!
  const [best, setBest] = useState(false)
  const all = loops(state.events, today)
  const score = (l: Loop) => (l.done ? l.done.plu + l.done.pendant + l.done.apres : -1)
  const given = all
    .filter((l) => l.req.by === state.me.id && (l.task || l.status === 'safeword'))
    .sort((a, b) => (best ? score(b) - score(a) : b.req.day.localeCompare(a.req.day)))
  const received = all.filter((l) => l.req.by !== state.me.id && l.task).sort((a, b) => b.req.day.localeCompare(a.req.day))
  const owed = tokens(state.events, partner.id, today)
  const days = [...new Set(state.events.filter((e) => (e.type === 'answer' || e.type === 'chat') && e.day < today).map((e) => e.day))].sort().reverse()

  return (
    <div className="stack wide-stack">
      {owed > 0 && (
        <div className="card row">
          <span>{partner.pseudo} doit <strong>{owed}</strong> token{owed > 1 ? 's' : ''}.</span>
          <button className="ghost small" onClick={() => act({ type: 'tokenUse' })}>Décompter un token</button>
        </div>
      )}

      {given.length > 0 && (
        <div className="card">
          <div className="row">
            <p className="kicker">Tâches données</p>
            <button className="ghost small" onClick={() => setBest(!best)}>{best ? 'Par date' : 'Les mieux notées'}</button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Date</th><th>Mood</th><th>Tâche</th><th>Plu</th><th>Pendant</th><th>Après</th><th>Commentaire</th></tr>
              </thead>
              <tbody>
                {given.map((l) => (
                  <tr key={l.req.id}>
                    <td className="date">{new Date(l.req.day + 'T12:00').toLocaleDateString('fr-FR')}</td>
                    <td className="mood" data-label="Mood">{l.mood ? <MoodLines m={l.mood} /> : '–'}</td>
                    <td className="tasks" data-label="Tâche">{l.task ? <TaskView l={l} cls="" /> : '–'}</td>
                    {l.done ? (
                      <>
                        <td className="note" data-label="Plu">{l.done.plu}</td><td className="note" data-label="Pendant">{l.done.pendant}</td><td className="note" data-label="Après">{l.done.apres}</td><td className="comment" data-label="Commentaire">{l.done.comment}</td>
                      </>
                    ) : (
                      <td colSpan={4} className="status">{l.status === 'safeword' ? 'Safeword' : l.status === 'nonrealisee' ? 'Non réalisée' : 'En cours'}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {received.length > 0 && (
        <div className="card">
          <p className="kicker">Tâches reçues</p>
          {received.map((l) => (
            <div key={l.req.id} className="received">
              <p className="muted">
                {new Date(l.req.day + 'T12:00').toLocaleDateString('fr-FR')} · <em>{statusWord(l)}</em>
              </p>
              {l.mood && <MoodLines m={l.mood} />}
              <TaskView l={l} cls="" />
            </div>
          ))}
        </div>
      )}

      {days.map((day) => {
        const ev = state.events.filter((e) => e.day === day)
        const answer = (by: string) => ev.find((e) => e.type === 'answer' && e.by === by)
        const a = answer(state.me.id), b = answer(partner.id)
        return (
          <details key={day} className="card">
            <summary>
              <span className="kicker">{fmtDay(day)}</span>
              <span className="q small">{questionOfDay(state.events, seedOf(ctx), day, QUESTIONS).text}</span>
            </summary>
            <p><strong>Toi :</strong> {a && 'text' in a ? a.text : '–'}</p>
            <p><strong>{partner.pseudo} :</strong> {b && 'text' in b ? b.text : '–'}</p>
            {ev.filter((e) => e.type === 'chat').sort(byAt).map((m) => (
              <p key={m.id} className={m.by === state.me.id ? 'bubble me' : 'bubble'}>{'text' in m && <Linked text={m.text} />}</p>
            ))}
          </details>
        )
      })}

      {!given.length && !received.length && !days.length && <div className="card arch"><p>Rien encore. Pas un nœud, pas une marque. Ça viendra.</p></div>}
    </div>
  )
}
