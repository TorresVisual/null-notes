import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DiagramReview } from './DiagramReview'

const note = { content: '', save: vi.fn(), flush: vi.fn(), isLoading: false }
vi.mock('../hooks/useNote', () => ({ useNote: () => note }))
vi.mock('../editor/extensions/NoteEmbedView', () => ({
  EmbedBody: ({ markdown }: { markdown: string }) => <div data-testid="body">{markdown}</div>,
}))

const DRAFT =
  '# Graphs\n\n<!--src:ai-->\n```mermaid\nflowchart TD\n  A --> B\n```\n\n> [!warning] Draft diagram\n> Redrawn by AI from ![](N.assets/fig.png). Check it against the image.\n'

beforeEach(() => {
  note.content = DRAFT
  note.save.mockReset()
})
afterEach(cleanup)

describe('DiagramReview', () => {
  it('shows the original beside the rendered diagram', () => {
    render(<DiagramReview path="/ws/N.md" onClose={vi.fn()} />)
    const [original, redrawn] = screen.getAllByTestId('body')
    expect(original?.textContent).toBe('![](N.assets/fig.png)')
    expect(redrawn?.textContent).toContain('A --> B')
  })

  it('approve saves an edited source as a plain mermaid block and closes', async () => {
    const onClose = vi.fn()
    render(<DiagramReview path="/ws/N.md" onClose={onClose} />)
    const source = screen.getByLabelText('Diagram source')
    await userEvent.clear(source)
    await userEvent.type(source, 'flowchart TD')
    await userEvent.click(screen.getByRole('button', { name: 'Approve diagram' }))
    expect(note.save).toHaveBeenCalledWith('# Graphs\n\n```mermaid\nflowchart TD\n```\n')
    expect(onClose).toHaveBeenCalled()
  })

  it('save source keeps it a draft', async () => {
    render(<DiagramReview path="/ws/N.md" onClose={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Diagram source'), 'x')
    await userEvent.click(screen.getByRole('button', { name: 'Save source' }))
    expect(note.save.mock.calls[0]?.[0]).toContain('<!--src:ai-->')
  })
})
