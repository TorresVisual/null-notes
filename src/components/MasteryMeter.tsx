import type { ConceptMastery, MasteryState } from '../types'

const BANDS: { label: string; states: MasteryState[] }[] = [
  { label: 'mastered', states: ['Mastered'] },
  { label: 'strong', states: ['Strong'] },
  { label: 'learning', states: ['Developing', 'Learning'] },
  { label: 'not started', states: ['Unfamiliar'] },
]

interface MasteryMeterProps {
  concepts: ConceptMastery[]
}

export function MasteryMeter({ concepts }: MasteryMeterProps) {
  const bands = BANDS.map(({ label, states }) => ({ label, count: concepts.filter((c) => states.includes(c.state)).length }))
  return (
    <div className="course-meter">
      <div className="course-meter-bar" aria-hidden="true">
        {bands.map(({ label, count }) => count > 0 && <i key={label} style={{ flexGrow: count }} data-band={label} />)}
      </div>
      <ul aria-label="Concept mastery">
        {bands.map(({ label, count }) => (
          <li key={label}>
            <b>{count}</b> {label}
          </li>
        ))}
      </ul>
    </div>
  )
}
