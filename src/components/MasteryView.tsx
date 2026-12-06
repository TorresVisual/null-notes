import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { api } from '../lib/tauri'
import { failure } from '../lib/failure'
import { useWorkspaceStore } from '../store/workspace'
import type { ConceptMastery, EvidenceRow, Game, MasteryState } from '../types'
import { ConceptMap } from './ConceptMap'
import { ExamRunner } from './ExamRunner'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'

interface MasteryViewProps {
  coursePath: string
  onClose: () => void
}

const STATES: MasteryState[] = ['Mastered', 'Strong', 'Developing', 'Learning', 'Unfamiliar']

function byKind(evidence: EvidenceRow[]): [string, EvidenceRow[]][] {
  const groups = new Map<string, EvidenceRow[]>()
  for (const row of evidence) groups.set(row.kind, [...(groups.get(row.kind) ?? []), row])
  return [...groups]
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

export function MasteryView({ coursePath, onClose }: MasteryViewProps) {
  const workspace = useWorkspaceStore((s) => s.path)
  const openTab = useWorkspaceStore((s) => s.openTab)
  const [concepts, setConcepts] = useState<ConceptMastery[] | null>(null)
  const [game, setGame] = useState<Game | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fighting, setFighting] = useState<string | null>(null)

  useEffect(() => {
    if (!workspace) return
    api.course.courseMastery(workspace, coursePath).then(setConcepts, (err) => setError(failure('load the mastery', err)))
    api.course.courseGame(workspace, coursePath).then(setGame, () => setGame(null))
  }, [workspace, coursePath, fighting])

  function openItem(item: string) {
    openTab(`${coursePath}/${item.split('#')[0]}`)
    onClose()
  }

  const summary = STATES.map((state) => [state, concepts?.filter((c) => c.state === state).length ?? 0] as const).filter(
    ([, n]) => n > 0,
  )

  if (fighting) return <ExamRunner coursePath={coursePath} lectures={[]} boss={fighting} onClose={() => setFighting(null)} />

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="settings-panel draft-review" showCloseButton={false}>
        <div className="settings-panel-header">
          <DialogTitle asChild>
            <h2>Mastery</h2>
          </DialogTitle>
          <button className="settings-panel-close" onClick={onClose} aria-label="Close mastery" title="Close mastery">
            <X size={16} />
          </button>
        </div>
        <div className="settings-panel-body draft-list">
          {error && <p className="template-empty-hint" role="alert">{error}</p>}
          {concepts?.length === 0 && <p className="template-empty-hint">No approved concepts yet.</p>}
          {summary.length > 0 && (
            <p className="course-counts mastery-summary" aria-label="Course overview">
              {summary.map(([state, n]) => (
                <span key={state}>
                  {state}: {n}
                </span>
              ))}
            </p>
          )}
          {concepts && concepts.length > 0 && <ConceptMap concepts={concepts} />}
          {game && (
            <section className="draft-section" aria-label="Progress">
              <div className="draft-section-head">
                <span className="mastery-name">Level {game.level}</span>
                <span className="course-counts mastery-state">
                  {game.xp} XP · {plural(game.streakDays, 'active day')}
                </span>
              </div>
              <p className="template-empty-hint">
                Levels come from mastered concepts only; XP is the first success on each item.
              </p>
              {game.bosses.length > 0 && (
                <div className="mastery-kind" role="group" aria-label="Boss fights">
                  <span className="course-counts">Boss fights</span>
                  <ul className="draft-flags">
                    {game.bosses.map((b) => (
                      <li key={b.lecture} className="draft-flag">
                        <span className="course-counts">Level {b.level}</span>
                        {b.unlocked ? (
                          <button className="trash-action" onClick={() => setFighting(b.lecture)}>
                            Fight {b.lecture}
                          </button>
                        ) : (
                          <span className="draft-flag-text">
                            {b.lecture}: locked until {b.waiting.join(', ')} {b.waiting.length === 1 ? 'reaches' : 'reach'} Developing
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {game.quests.length > 0 && (
                <div className="mastery-kind" role="group" aria-label="Today's quests">
                  <span className="course-counts">Today&apos;s quests</span>
                  <ul className="draft-flags">
                    {game.quests.map((q) => (
                      <li key={q.name} className="draft-flag">
                        <span className="draft-flag-text">
                          {q.name}: {q.reasons[0]}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {game.gains.length > 0 && (
                <div className="mastery-kind" role="group" aria-label="XP gains">
                  <span className="course-counts">XP gains</span>
                  <ul className="draft-flags">
                    {game.gains.map((g) => (
                      <li key={g.attempt} className="draft-flag">
                        <button className="trash-action" onClick={() => openItem(g.item)} title={g.item}>
                          {g.t.slice(0, 10)}
                        </button>
                        <span className="draft-flag-text">
                          +{g.xp} XP for a {g.kind} success
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
          {concepts?.map((concept) => (
            <section key={concept.name} className="draft-section" aria-label={`Concept ${concept.name}`}>
              <div className="draft-section-head">
                <span className="mastery-name">{concept.name}</span>
                <span className="course-counts mastery-state">
                  {concept.state} · {plural(concept.points, 'point')} on {plural(concept.successDays, 'day')}
                </span>
              </div>
              <ul className="draft-flags">
                {concept.reasons.map((reason) => (
                  <li key={reason} className="draft-flag">
                    <span className="draft-flag-text">{reason}</span>
                  </li>
                ))}
              </ul>
              {concept.repeated.length > 0 && (
                <div className="mastery-kind" role="group" aria-label="Repeated mistakes">
                  <span className="course-counts">Repeated mistakes</span>
                  <ul className="draft-flags">
                    {concept.repeated.map((m) => (
                      <li key={m.item} className="draft-flag">
                        <button className="trash-action" onClick={() => openItem(m.item)} title={m.item}>
                          {m.item.slice(m.item.lastIndexOf('/') + 1).split('#')[0]}
                        </button>
                        <span className="draft-flag-text">
                          {m.kind} · missed {m.misses} times · last {m.last.slice(0, 10)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {byKind(concept.evidence).map(([kind, rows]) => (
                <div key={kind} className="mastery-kind" role="group" aria-label={`${kind} evidence`}>
                  <span className="course-counts">{kind}</span>
                  <ul className="draft-flags">
                    {rows.map((row) => (
                      <li key={row.id} className="draft-flag">
                        <button className="trash-action" onClick={() => openItem(row.item)} title={row.item}>
                          {row.t.slice(0, 10)}
                        </button>
                        <span className="draft-flag-text">
                          {Math.round(row.score * 100)}% by {row.by === 'check' ? 'automatic check' : 'your own grade'}
                          {' → '}
                          {row.points > 0 ? `+${plural(row.points, 'point')}` : 'no points (below 70%)'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
