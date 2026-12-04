import { useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, ShieldQuestion } from 'lucide-react'

import { rummyLessons } from './Tutorial'
import { callBreakLessons } from '../../callbreak/callBreakRules'
import '../../callbreak/styles/callbreak.css'

export const GAME_INFO = {
  rummy: { name: 'Rummy', lessons: rummyLessons },
  callbreak: { name: 'Call Break', lessons: callBreakLessons }
}

const KNOWN_KEY = 'gamescore_rules_known'

const knownKey = (game, name) => `${game}:${String(name || '').trim().toLowerCase()}`

// Players who answered the rules check in this visit (so an online player who
// already answered it before joining isn't asked again in the room).
const confirmedThisVisit = new Set()
export const hasConfirmedRules = (game, name) => confirmedThisVisit.has(knownKey(game, name))

function readKnown() {
  try {
    return JSON.parse(localStorage.getItem(KNOWN_KEY)) || {}
  } catch {
    return {}
  }
}

function rememberKnown(game, name, known) {
  try {
    const all = readKnown()
    all[knownKey(game, name)] = known
    localStorage.setItem(KNOWN_KEY, JSON.stringify(all))
  } catch {
    // Storage unavailable: the box just starts unticked next time.
  }
}

// Asked before a game starts, once for every human player at the table:
// "Do you know the rules?" Ticking "I know the rules" skips them; otherwise
// every rule is listed to read first. The tick is remembered for next time.
export default function RulesGate({ game, players, onDone, onBack }) {
  const info = GAME_INFO[game] ?? GAME_INFO.rummy
  const names = players?.length ? players : ['Player']
  const [index, setIndex] = useState(0)
  const [known, setKnown] = useState(() => Boolean(readKnown()[knownKey(game, names[0])]))

  const name = names[index]
  const isLast = index === names.length - 1

  const next = () => {
    rememberKnown(game, name, known)
    confirmedThisVisit.add(knownKey(game, name))
    if (isLast) {
      onDone?.()
      return
    }
    const following = names[index + 1]
    setIndex(index + 1)
    setKnown(Boolean(readKnown()[knownKey(game, following)]))
    window.scrollTo(0, 0)
  }

  const back = () => {
    if (index === 0) {
      onBack?.()
      return
    }
    setIndex(index - 1)
    setKnown(Boolean(readKnown()[knownKey(game, names[index - 1])]))
  }

  return (
    <main className="rummy-tutorial-screen">
      <section className="rummy-tutorial-container cb-gate" key={`${game}-${index}`}>
        <header className="rummy-tutorial-header">
          <div className="rummy-tutorial-heading-icon">
            <ShieldQuestion size={25} />
          </div>
          <div>
            <span className="rummy-tutorial-eyebrow">
              BEFORE YOU PLAY{names.length > 1 ? ` · PLAYER ${index + 1} OF ${names.length}` : ''}
            </span>
            <h1>{info.name} rules</h1>
            <p>
              {names.length > 1 ? <>Pass the device to <strong>{name}</strong>. </> : null}
              Every player confirms the rules before the game starts.
            </p>
          </div>
        </header>

        <label className={`cb-gate-check ${known ? 'is-checked' : ''}`}>
          <input
            type="checkbox"
            checked={known}
            onChange={(event) => setKnown(event.target.checked)}
          />
          <span className="cb-gate-box" aria-hidden="true">
            {known && <CheckCircle2 size={18} />}
          </span>
          <span>
            <strong>{name}, do you know the rules of {info.name}?</strong>
            <small>Tick “I know the rules” to skip them. Leave it unticked to read every rule first.</small>
            <em>I know the rules</em>
          </span>
        </label>

        {!known && (
          <div className="cb-gate-rules" aria-label={`${info.name} rules`}>
            {info.lessons.map((lesson, lessonIndex) => (
              <article key={lesson.title} className="cb-gate-section">
                <h2>
                  <span>{lessonIndex + 1}</span>
                  {lesson.title}
                </h2>
                <ul className="rummy-lesson-points">
                  {lesson.points.map((point) => (
                    <li key={point}>
                      <CheckCircle2 className="rummy-lesson-check" size={18} strokeWidth={2.5} />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        )}

        <footer className="rummy-tutorial-controls">
          <button type="button" className="rummy-tutorial-previous" onClick={back}>
            <ArrowLeft size={17} />
            Back
          </button>
          <button type="button" className="rummy-tutorial-next" onClick={next}>
            {known ? <ArrowRight size={18} /> : <BookOpen size={18} />}
            {known
              ? isLast ? 'Skip rules & start' : 'Skip rules · next player'
              : isLast ? "I've read the rules · start" : "I've read the rules · next player"}
          </button>
        </footer>
      </section>
    </main>
  )
}
