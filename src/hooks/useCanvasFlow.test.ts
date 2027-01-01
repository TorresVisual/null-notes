import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { EdgeChangeset, NodeChangeset } from '@xyflow/react'
import { useCanvasFlow } from './useCanvasFlow'
import type { Canvas } from '../lib/jsonCanvas'
import type { FlowEdge, FlowNode } from '../lib/canvasFlow'

const canvas: Canvas = {
  nodes: [
    { id: 'a', type: 'text', x: 0, y: 0, width: 250, height: 60, text: 'a' },
    { id: 'b', type: 'text', x: 400, y: 0, width: 250, height: 60, text: 'b' },
  ],
  edges: [{ id: 'e', fromNode: 'a', toNode: 'b' }],
  lastPass: 0,
}
const NONE: ReadonlySet<number> = new Set()

function mount() {
  const onChange = vi.fn<(next: Canvas) => void>()
  const { result } = renderHook(() => useCanvasFlow(canvas, onChange, NONE))
  return { result, onChange }
}

describe('useCanvasFlow', () => {
  it('moves a card live and saves it once the drag ends', () => {
    const { result, onChange } = mount()

    act(() =>
      result.current.onNodesChange(
        new NodeChangeset<FlowNode>([{ id: 'a', type: 'position', position: { x: 10, y: 20 }, dragging: true }]),
      ),
    )
    expect(result.current.nodes[0]?.position).toEqual({ x: 10, y: 20 })
    expect(onChange).not.toHaveBeenCalled()

    act(() =>
      result.current.onNodesChange(new NodeChangeset<FlowNode>([{ id: 'a', type: 'position', dragging: false }])),
    )
    expect(onChange.mock.lastCall?.[0].nodes[0]).toMatchObject({ id: 'a', x: 10, y: 20 })
  })

  it('removes a deleted card and its edge from the canvas', () => {
    const { result, onChange } = mount()

    act(() => result.current.onNodesChange(new NodeChangeset<FlowNode>([{ id: 'a', type: 'remove' }])))

    expect(result.current.nodes.map((n) => n.id)).toEqual(['b'])
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ nodes: [{ id: 'b' }], edges: [] })
  })

  it('removes a deleted edge from the canvas', () => {
    const { result, onChange } = mount()

    act(() => result.current.onEdgesChange(new EdgeChangeset<FlowEdge>([{ id: 'e', type: 'remove' }])))

    expect(result.current.edges).toEqual([])
    expect(onChange.mock.lastCall?.[0].edges).toEqual([])
  })
})
