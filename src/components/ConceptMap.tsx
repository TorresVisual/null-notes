import { useMemo } from 'react'
import { conceptMap } from '../lib/conceptMap'
import { layoutGraph } from '../lib/graphLayout'
import type { ConceptMastery } from '../types'

const LABEL: Record<string, string> = { locked: 'locked', 'in-progress': 'in progress', mastered: 'mastered' }

export function ConceptMap({ concepts }: { concepts: ConceptMastery[] }) {
  const { nodes, edges, viewBox } = useMemo(() => {
    const map = conceptMap(concepts)
    return layoutGraph(map.nodes, map.edges)
  }, [concepts])

  return (
    <svg className="concept-map" viewBox={viewBox} role="img" aria-label="Concept map">
      {edges.map((e) => (
        <line
          key={`${e.source.id}|${e.target.id}`}
          className="graph-edge graph-edge-link"
          x1={e.source.x}
          y1={e.source.y}
          x2={e.target.x}
          y2={e.target.y}
        />
      ))}
      {nodes.map((n) => (
        <g key={n.id} className={`graph-node concept-node concept-${n.skill}`} data-skill={n.skill}>
          <title>{`${n.id}: ${LABEL[n.skill]} (${n.state})`}</title>
          <circle cx={n.x} cy={n.y} r={8} />
          <text x={n.x} y={n.y - 13} textAnchor="middle">
            {n.id}
          </text>
        </g>
      ))}
    </svg>
  )
}
