import { useEffect, useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { LoadingStatus } from './LoadingStatus'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'
import { useNotesStore } from '../store/notes'
import { useWorkspaceStore } from '../store/workspace'
import { api } from '../lib/tauri'
import { buildGraph, scopeNotes } from '../lib/graph'
import { layoutGraph } from '../lib/graphLayout'
import type { GraphLink, GraphTag } from '../types'

interface GraphViewProps {
  onClose: () => void
}

export function GraphView({ onClose }: GraphViewProps) {
  const notes = useNotesStore((s) => s.notes)
  const workspacePath = useWorkspaceStore((s) => s.path)
  const openTab = useWorkspaceStore((s) => s.openTab)
  const [links, setLinks] = useState<GraphLink[]>([])
  const [tags, setTags] = useState<GraphTag[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (!workspacePath) return
    setIsLoading(true)
    setLoadError(null)
    Promise.all([api.notes.graphLinks(workspacePath), api.notes.graphTags(workspacePath)])
      .then(([l, t]) => {
        setLinks(l)
        setTags(t)
      })
      .catch((e: unknown) => setLoadError(String(e)))
      .finally(() => setIsLoading(false))
  }, [workspacePath])

  const scopedNotes = useMemo(() => scopeNotes(notes, tags, query), [notes, tags, query])
  const { nodes: rawNodes, edges: rawEdges } = useMemo(
    () => buildGraph(scopedNotes, links, tags),
    [scopedNotes, links, tags],
  )
  const { nodes, edges, viewBox } = useMemo(() => layoutGraph(rawNodes, rawEdges), [rawNodes, rawEdges])

  function open(path: string) {
    openTab(path)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="graph-view" showCloseButton={false} aria-describedby={undefined}>
        <div className="settings-panel-header">
          <DialogTitle asChild>
            <h2>Connections</h2>
          </DialogTitle>
          <button className="settings-panel-close" onClick={onClose} aria-label="Close connections graph" title="Close connections graph">
            <X size={16} />
          </button>
        </div>
        <input
          type="text"
          className="graph-view-filter-input"
          value={query}
          placeholder="folder:Course101 or tag:midterm — leave blank for the whole workspace"
          onChange={(e) => setQuery(e.target.value)}
        />
        {isLoading ? (
          <LoadingStatus />
        ) : loadError ? (
          <p className="empty-state">
            Couldn&apos;t load the graph.
            <span className="empty-state-detail">{loadError}</span>
          </p>
        ) : notes.length === 0 ? (
          <p className="empty-state">
            No notes yet.
            <span className="empty-state-detail">
              This graphs [[wiki-links]] and shared #tags between notes — create a couple of notes
              and link or tag them to see connections here.
            </span>
          </p>
        ) : nodes.length === 0 ? (
          <p className="empty-state">
            No notes match this filter.
            <span className="empty-state-detail">Try a different folder: or tag:, or clear the field.</span>
          </p>
        ) : (
          <svg className="graph-svg" viewBox={viewBox} role="img" aria-label="Note connections graph">
            {edges.map((e) => (
              <line
                key={`${e.source.id}|${e.target.id}|${e.kind}`}
                className={`graph-edge graph-edge-${e.kind}`}
                x1={e.source.x}
                y1={e.source.y}
                x2={e.target.x}
                y2={e.target.y}
              />
            ))}
            {nodes.map((n) => (
              <g
                key={n.id}
                className="graph-node"
                onClick={() => open(n.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    open(n.id)
                  }
                }}
                role="button"
                tabIndex={0}
                aria-label={`Open ${n.title}`}
              >
                <circle cx={n.x} cy={n.y} r={8} />
                <text x={n.x} y={n.y - 13} textAnchor="middle">
                  {n.title}
                </text>
              </g>
            ))}
          </svg>
        )}
      </DialogContent>
    </Dialog>
  )
}
