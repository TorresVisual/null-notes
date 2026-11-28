import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react'
import { platform } from '@tauri-apps/plugin-os'
import { NoteEditor } from './NoteEditor'
import { TooltipProvider } from '../components/ui/tooltip'
import { useMobileEditStore } from '../store/mobileEdit'

vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: vi.fn() }))

const PIXEL = 'data:image/png;base64,iVBORw0KGgo='

function mount(content: string, onChange: (markdown: string) => void = () => {}) {
  return render(
    <TooltipProvider>
      <NoteEditor
        content={content}
        notePath="/a.md"
        spellcheck={false}
        spellcheckLanguage="en"
        onChange={onChange}
        onFlashcardCommand={() => {}}
      />
    </TooltipProvider>,
  )
}

function noteImage(): Promise<HTMLElement> {
  return screen.findByRole('img', { name: 'diagram' })
}

function lightbox(): HTMLElement | null {
  return screen.queryByRole('dialog')
}

async function openLightbox() {
  fireEvent.doubleClick(await noteImage())
  return screen.findByRole('dialog')
}

afterEach(() => {
  cleanup()
  vi.mocked(platform).mockReturnValue('windows')
  useMobileEditStore.setState({ editingPath: null })
})

describe('image lightbox', () => {
  it('opens on double-click in the editable editor, showing the same image', async () => {
    mount(`![diagram](${PIXEL})`)

    const dialog = await openLightbox()

    expect(dialog.querySelector('img')?.getAttribute('src')).toBe(PIXEL)
  })

  it('leaves a single click to selection in the editable editor', async () => {
    mount(`![diagram](${PIXEL})`)

    fireEvent.click(await noteImage())

    expect(lightbox()).toBeNull()
  })

  it('opens on a single tap in read mode', async () => {
    vi.mocked(platform).mockReturnValue('android')
    mount(`![diagram](${PIXEL})`)

    fireEvent.click(await noteImage())

    expect(await screen.findByRole('dialog')).toBeTruthy()
  })

  it('zooms an HTML image with explicit dimensions too', async () => {
    mount(`<img src="${PIXEL}" alt="diagram" width="10" height="10">`)

    expect(await openLightbox()).toBeTruthy()
  })

  it('does not zoom an occlusion card, which would reveal the hidden region', async () => {
    mount(`![diagram](${PIXEL} "occlude=0.1,0.1,0.2,0.2")`)

    fireEvent.doubleClick(await noteImage())

    expect(lightbox()).toBeNull()
  })

  it('closes on Esc, without editing the note, and gives the editor focus back', async () => {
    const onChange = vi.fn()
    mount(`![diagram](${PIXEL})`, onChange)
    await noteImage()
    screen.getByRole('textbox', { name: 'Note' }).focus()
    await openLightbox()

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })

    await waitFor(() => expect(lightbox()).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Note' })))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('closes on a click outside the image', async () => {
    mount(`![diagram](${PIXEL})`)
    await openLightbox()
    const overlay = document.querySelector('[data-slot="dialog-overlay"]')
    if (!overlay) throw new Error('no overlay')
    // Radix arms its outside-pointer listener on the next tick.
    await new Promise((resolve) => setTimeout(resolve, 0))

    fireEvent.pointerDown(overlay)
    fireEvent.click(overlay)

    await waitFor(() => expect(lightbox()).toBeNull())
  })

  it('closes on a click on the frame around the image', async () => {
    mount(`![diagram](${PIXEL})`)
    const dialog = await openLightbox()

    fireEvent.click(dialog)

    await waitFor(() => expect(lightbox()).toBeNull())
  })

  it('leaves a linked image to its link', async () => {
    vi.mocked(platform).mockReturnValue('android')
    mount(`[![diagram](${PIXEL})](https://example.com)`)

    fireEvent.click(await noteImage())

    expect(lightbox()).toBeNull()
  })

  it('toggles between fitted and actual size when the enlarged image is clicked', async () => {
    mount(`![diagram](${PIXEL})`)
    await openLightbox()
    const toggle = screen.getByRole('button', { name: 'Actual size' })
    expect(toggle.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(toggle)

    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(lightbox()).not.toBeNull()
  })
})
