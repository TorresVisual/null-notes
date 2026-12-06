import { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide } from 'd3-force'
import type { SimulationNodeDatum, SimulationLinkDatum } from 'd3-force'

export type Positioned<N> = N & { x: number; y: number }

export interface PositionedEdge<N, K extends string> {
  source: Positioned<N>
  target: Positioned<N>
  kind: K
}

// Runs the simulation to convergence synchronously (manual .tick(), no
// .on('tick') animation loop) so the graph renders once, fully settled —
// "stays responsive at a few hundred notes" means no per-frame React
// re-renders during layout, not a live physics animation.
export function layoutGraph<N extends { id: string }, K extends string>(
  nodes: N[],
  edges: { source: string; target: string; kind: K }[],
) {
  const simNodes: (N & SimulationNodeDatum)[] = nodes.map((n) => ({ ...n }))
  const simLinks: SimulationLinkDatum<N & SimulationNodeDatum>[] = edges.map((e) => ({ ...e }))

  const simulation = forceSimulation(simNodes)
    .force(
      'link',
      forceLink<N & SimulationNodeDatum, SimulationLinkDatum<N & SimulationNodeDatum>>(simLinks)
        .id((d) => d.id)
        .distance(80)
        .strength(0.3),
    )
    .force('charge', forceManyBody().strength(-160))
    .force('center', forceCenter(0, 0))
    .force('collide', forceCollide(28))
    .stop()

  for (let i = 0; i < 300; i++) simulation.tick()

  const positioned: Positioned<N>[] = simNodes.map((n) => ({ ...n, x: n.x ?? 0, y: n.y ?? 0 }))
  const byId = new Map(positioned.map((n) => [n.id, n]))
  const positionedEdges: PositionedEdge<N, K>[] = edges.flatMap((e) => {
    const source = byId.get(e.source)
    const target = byId.get(e.target)
    return source && target ? [{ source, target, kind: e.kind }] : []
  })

  const PADDING = 60
  const xs = positioned.map((n) => n.x)
  const ys = positioned.map((n) => n.y)
  const minX = (xs.length ? Math.min(...xs) : 0) - PADDING
  const minY = (ys.length ? Math.min(...ys) : 0) - PADDING
  const maxX = (xs.length ? Math.max(...xs) : 0) + PADDING
  const maxY = (ys.length ? Math.max(...ys) : 0) + PADDING
  const viewBox = `${minX} ${minY} ${Math.max(maxX - minX, 1)} ${Math.max(maxY - minY, 1)}`

  return { nodes: positioned, edges: positionedEdges, viewBox }
}
