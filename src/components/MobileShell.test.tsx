import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createPortal } from 'react-dom'
import { platform } from '@tauri-apps/plugin-os'
import { onBackButtonPress } from '@tauri-apps/api/app'
import { MobileShell } from './MobileShell'
import { ImageLightbox } from './ImageLightbox'
import { api } from '../lib/tauri'
import { useWorkspaceStore } from '../store/workspace'
import { discardIfUntouched } from '../hooks/useQuickNote'
import { useMobileOnboardingStore } from '../store/mobileOnboarding'
import { useActionSheetStore } from '../store/actionSheet'
import { useSettingsNavStore } from '../store/settingsNav'
import { clearNavigationHistory } from '../lib/navigationHistory'
import { useSettingsStore, DEFAULT_SETTINGS } from '../store/settings'

vi.mock('@tauri-apps/plugin-os', () => ({ platform: vi.fn(() => 'android') }))
vi.mock('@tauri-apps/api/app', () => ({ onBackButtonPress: vi.fn() }))
vi.mock('../lib/tauri', () => ({
  api: {
    window: { exitApp: vi.fn() },
    notes: { backlinksForWithContext: vi.fn(() => Promise.resolve([{ note: { path: '/ws/b.md', title: 'Linker' }, snippet: '' }])) },
  },
}))
vi.mock('../hooks/useNote', () => ({ useNote: () => ({ content: '# Intro\n\n## Details\n' }) }))
vi.mock('../hooks/useQuickNote', () => ({ discardIfUntouched: vi.fn() }))
vi.mock('./MobileNotes', () => ({ MobileNotes: () => <div>notes-screen</div> }))
vi.mock('./MobileOnboarding', () => ({ MobileOnboarding: () => <div>onboarding-screen</div> }))

let press: () => void

function setup(over: Partial<React.ComponentProps<typeof MobileShell>> = {}) {
  const props: React.ComponentProps<typeof MobileShell> = {
    activeOverlay: null,
    openOverlay: vi.fn(),
    closeOverlay: vi.fn(),
    onReviewOpen: vi.fn(),
    onNewNote: vi.fn(),
    runCommand: vi.fn(),
    hasWorkspace: true,
    noteTitle: 'Lecture 7',
    home: <div>home-screen</div>,
    editor: <div>editor-screen</div>,
    saveStatus: <span>saved</span>,
    gitBars: <div>git-bars</div>,
    overlays: <div>overlays</div>,
    onSyncNow: vi.fn(),
    syncing: false,
    ...over,
  }
  const view = render(<MobileShell {...props} />)
  return { props, ...view }
}

beforeEach(() => {
  useWorkspaceStore.setState({ activeTab: null, openTabs: [], repoMode: null, recentWorkspaces: [] })
  clearNavigationHistory()
  useMobileOnboardingStore.setState({ step: 'start' })
  vi.mocked(platform).mockReturnValue('android')
  vi.mocked(onBackButtonPress).mockImplementation(async (cb) => {
    press = () => cb({ canGoBack: false })
    return { unregister: vi.fn() } as never
  })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('MobileShell tabs', () => {
  it('starts on Home and switches to Notes', async () => {
    setup()
    expect(screen.getByText('home-screen')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Notes' }))
    expect(screen.getByText('notes-screen')).toBeInTheDocument()
    expect(screen.queryByText('home-screen')).not.toBeInTheDocument()
  })

  it('Search opens its overlay instead of switching screen', async () => {
    const { props } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(props.openOverlay).toHaveBeenCalledWith('search')
    expect(screen.getByText('home-screen')).toBeInTheDocument()
  })

  it('has no Review tab: the bar is Home, Notes, Search, More', () => {
    setup()
    const bar = screen.getByRole('navigation', { name: 'Main' })
    expect(Array.from(bar.querySelectorAll('button'), (b) => b.textContent)).toEqual(['Home', 'Notes', 'Search', 'More'])
  })

  it('highlights the tab whose overlay is open', () => {
    setup({ activeOverlay: 'search' })
    expect(screen.getByRole('button', { name: 'Search' })).toHaveAttribute('aria-current', 'page')
  })
})

describe('MobileShell More sheet', () => {
  it('opens, hands the chosen overlay to openOverlay, and closes', async () => {
    const { props } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'More' }))
    await userEvent.click(screen.getByRole('button', { name: 'Settings' }))
    expect(props.openOverlay).toHaveBeenCalledWith('settings')
    expect(screen.queryByRole('button', { name: 'Tasks' })).not.toBeInTheDocument()
  })

  it('Review in the sheet opens the review overlay and closes the sheet', async () => {
    const { props } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'More' }))
    await userEvent.click(screen.getByRole('button', { name: 'Review' }))
    expect(props.onReviewOpen).toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'More' })).not.toBeInTheDocument()
  })

  it('reaches Deck View (and so cram) from the sheet', async () => {
    const { props } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'More' }))
    await userEvent.click(screen.getByRole('button', { name: 'Deck & cram' }))
    expect(props.openOverlay).toHaveBeenCalledWith('deck')
  })

  it('reaches the quick switcher and command palette from the sheet', async () => {
    const { props } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'More' }))
    await userEvent.click(screen.getByRole('button', { name: 'Quick switcher' }))
    expect(props.openOverlay).toHaveBeenCalledWith('switcher')
    await userEvent.click(screen.getByRole('button', { name: 'More' }))
    await userEvent.click(screen.getByRole('button', { name: 'Command palette' }))
    expect(props.openOverlay).toHaveBeenCalledWith('palette')
  })

  it('reaches them from the editor top bar, where the tab bar is hidden', async () => {
    useWorkspaceStore.setState({ activeTab: '/ws/a.md', openTabs: ['/ws/a.md'] })
    const { props } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Quick switcher' }))
    expect(props.openOverlay).toHaveBeenCalledWith('switcher')
    await userEvent.click(screen.getByRole('button', { name: 'Command palette' }))
    expect(props.openOverlay).toHaveBeenCalledWith('palette')
  })

  it('offers Sync now only when a sync handler exists', async () => {
    const { unmount } = setup({ onSyncNow: null })
    await userEvent.click(screen.getByRole('button', { name: 'More' }))
    expect(screen.queryByRole('button', { name: 'Sync now' })).not.toBeInTheDocument()
    unmount()
    const { props } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'More' }))
    await userEvent.click(screen.getByRole('button', { name: 'Sync now' }))
    expect(props.onSyncNow).toHaveBeenCalled()
  })
})

describe('MobileShell new-note button', () => {
  it('shows on Home and Notes and calls onNewNote', async () => {
    const { props } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'New note' }))
    expect(props.onNewNote).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByRole('button', { name: 'Notes' }))
    expect(screen.getByRole('button', { name: 'New note' })).toBeInTheDocument()
  })

  it('is hidden over the Search overlay, while the editor is open, and without a workspace', () => {
    const { unmount } = setup({ activeOverlay: 'search' })
    expect(screen.queryByRole('button', { name: 'New note' })).not.toBeInTheDocument()
    unmount()

    useWorkspaceStore.setState({ activeTab: '/ws/a.md', openTabs: ['/ws/a.md'] })
    const editorView = setup()
    expect(screen.queryByRole('button', { name: 'New note' })).not.toBeInTheDocument()
    editorView.unmount()

    useWorkspaceStore.setState({ activeTab: null, openTabs: [] })
    setup({ hasWorkspace: false })
    expect(screen.queryByRole('button', { name: 'New note' })).not.toBeInTheDocument()
  })
})

describe('MobileShell editor screen', () => {
  it('shows the editor, title and save status, and hides the tab bar when a note is active', () => {
    useWorkspaceStore.setState({ activeTab: '/ws/a.md', openTabs: ['/ws/a.md'] })
    setup()
    expect(screen.getByText('editor-screen')).toBeInTheDocument()
    expect(screen.getByText('Lecture 7')).toBeInTheDocument()
    expect(screen.getByText('saved')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
  })

  it('the back arrow leaves the editor but keeps the tab open', async () => {
    useWorkspaceStore.setState({ activeTab: '/ws/a.md', openTabs: ['/ws/a.md'] })
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(useWorkspaceStore.getState().activeTab).toBeNull()
    expect(useWorkspaceStore.getState().openTabs).toEqual(['/ws/a.md'])
    expect(screen.getByText('home-screen')).toBeInTheDocument()
  })
})

describe('leaving a quick note', () => {
  it('offers the open note to the cleanup from the back arrow and from system Back', async () => {
    useWorkspaceStore.setState({ activeTab: '/ws/a.md', openTabs: ['/ws/a.md'] })
    setup()
    await act(async () => {})
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(discardIfUntouched).toHaveBeenLastCalledWith('/ws/a.md')

    act(() => useWorkspaceStore.setState({ activeTab: '/ws/b.md', openTabs: ['/ws/a.md', '/ws/b.md'] }))
    act(() => press())
    expect(discardIfUntouched).toHaveBeenLastCalledWith('/ws/b.md')
  })
})

describe('note history in the editor', () => {
  const openLinked = () => {
    useWorkspaceStore.setState({ activeTab: '/ws/a.md', openTabs: ['/ws/a.md'] })
    setup()
    act(() => useWorkspaceStore.getState().openTab('/ws/b.md'))
  }

  it('steps back and forward between notes from the top bar', async () => {
    openLinked()
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(useWorkspaceStore.getState().activeTab).toBe('/ws/a.md')
    await userEvent.click(screen.getByRole('button', { name: 'Forward' }))
    expect(useWorkspaceStore.getState().activeTab).toBe('/ws/b.md')
    expect(screen.queryByRole('button', { name: 'Forward' })).toBeNull()
  })

  it('system Back steps through history before it closes the editor', async () => {
    openLinked()
    await act(async () => {})
    act(() => press())
    expect(useWorkspaceStore.getState().activeTab).toBe('/ws/a.md')
    act(() => press())
    expect(useWorkspaceStore.getState().activeTab).toBeNull()
  })

  it('does not carry history across a closed editor', async () => {
    openLinked()
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    act(() => useWorkspaceStore.getState().openTab('/ws/c.md'))
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(useWorkspaceStore.getState().activeTab).toBeNull()
  })
})

describe('MobileShell system Back', () => {
  it('pops overlay, then editor, then non-Home tab, then exits', async () => {
    useWorkspaceStore.setState({ activeTab: '/ws/a.md', openTabs: ['/ws/a.md'] })
    const { props, rerender } = setup({ activeOverlay: 'settings' })
    await act(async () => {})

    act(() => press())
    expect(props.closeOverlay).toHaveBeenCalledTimes(1)

    rerender(<MobileShell {...props} activeOverlay={null} />)
    act(() => press())
    expect(useWorkspaceStore.getState().activeTab).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Notes' }))
    act(() => press())
    expect(screen.getByText('home-screen')).toBeInTheDocument()

    act(() => press())
    expect(api.window.exitApp).toHaveBeenCalledTimes(1)
  })
})

describe('MobileShell Back inside Settings', () => {
  afterEach(() => useSettingsNavStore.setState({ section: null }))

  it('steps from an open settings section to the section list before closing the overlay', async () => {
    useSettingsNavStore.setState({ section: 'editor' })
    const { props } = setup({ activeOverlay: 'settings' })
    await act(async () => {})

    act(() => press())
    expect(useSettingsNavStore.getState().section).toBeNull()
    expect(props.closeOverlay).not.toHaveBeenCalled()

    act(() => press())
    expect(props.closeOverlay).toHaveBeenCalledTimes(1)
  })
})

describe('MobileShell action sheet', () => {
  it('system Back closes an open row sheet before leaving the tab', async () => {
    setup()
    await act(async () => {})
    await userEvent.click(screen.getByRole('button', { name: 'Notes' }))
    act(() => useActionSheetStore.getState().open({ title: 'ss', actions: [] }))
    expect(screen.getByRole('dialog', { name: 'ss' })).toBeInTheDocument()

    act(() => press())
    expect(screen.queryByRole('dialog', { name: 'ss' })).not.toBeInTheDocument()
    expect(screen.getByText('notes-screen')).toBeInTheDocument()
  })
})

describe('MobileShell without a workspace', () => {
  it('shows the sign-in onboarding on first run, with no tab bar', () => {
    setup({ hasWorkspace: false })
    expect(screen.getByText('onboarding-screen')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'More' })).not.toBeInTheDocument()
  })

  it('still shows the onboarding when there are recent workspaces', () => {
    useWorkspaceStore.setState({ recentWorkspaces: ['/ws'] })
    setup({ hasWorkspace: false })
    expect(screen.getByText('onboarding-screen')).toBeInTheDocument()
  })

  it('Back steps out of an onboarding screen to the start before exiting', async () => {
    useMobileOnboardingStore.setState({ step: 'repos' })
    setup({ hasWorkspace: false })
    await act(async () => {})

    act(() => press())
    expect(useMobileOnboardingStore.getState().step).toBe('start')
    expect(api.window.exitApp).not.toHaveBeenCalled()

    act(() => press())
    expect(api.window.exitApp).toHaveBeenCalledTimes(1)
  })
})

describe('MobileShell pull-down', () => {
  function pull(el: Element, from: number, to: number, endX = 100) {
    fireEvent.touchStart(el, { touches: [{ clientX: 100, clientY: from }] })
    fireEvent.touchEnd(el, { changedTouches: [{ clientX: endX, clientY: to }] })
  }
  const openNote = () => useWorkspaceStore.setState({ activeTab: '/ws/a.md', openTabs: ['/ws/a.md'] })

  beforeEach(() => useSettingsStore.setState({ settings: DEFAULT_SETTINGS }))

  it('runs the configured command when pulled down in the editor', () => {
    openNote()
    const { props } = setup()
    pull(screen.getByText('editor-screen').parentElement as Element, 100, 260)
    expect(props.runCommand).toHaveBeenCalledWith('command-palette')
  })

  it('runs it on Home too', () => {
    const { props } = setup()
    pull(screen.getByText('home-screen').parentElement as Element, 100, 260)
    expect(props.runCommand).toHaveBeenCalledWith('command-palette')
  })

  it('ignores a short drag, a sideways drag and an upward drag', () => {
    openNote()
    const { props } = setup()
    const main = screen.getByText('editor-screen').parentElement as Element
    pull(main, 100, 150)
    pull(main, 100, 300, 300)
    pull(main, 300, 100)
    expect(props.runCommand).not.toHaveBeenCalled()
  })

  it('ignores a pull that starts while the content is scrolled', () => {
    openNote()
    const { props } = setup()
    const main = screen.getByText('editor-screen').parentElement as HTMLElement
    main.scrollTop = 40
    pull(screen.getByText('editor-screen'), 100, 260)
    expect(props.runCommand).not.toHaveBeenCalled()
  })

  it('does nothing when the setting is off', () => {
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, pullDownCommand: '' } })
    openNote()
    const { props } = setup()
    pull(screen.getByText('editor-screen').parentElement as Element, 100, 260)
    expect(props.runCommand).not.toHaveBeenCalled()
  })

  it('does nothing while an overlay is open', () => {
    openNote()
    const { props } = setup({ activeOverlay: 'palette' })
    pull(screen.getByText('editor-screen').parentElement as Element, 100, 260)
    expect(props.runCommand).not.toHaveBeenCalled()
  })
})

describe('MobileShell with something portalled over the editor', () => {
  const portalled = () => createPortal(<div>portalled</div>, document.body)

  beforeEach(() => {
    useSettingsStore.setState({ settings: DEFAULT_SETTINGS })
    useWorkspaceStore.setState({ activeTab: '/ws/a.md', openTabs: ['/ws/a.md'], path: '/ws' })
  })

  it('does not treat a downward drag on it as a pull-down', () => {
    const { props } = setup({ editor: portalled() })
    const el = screen.getByText('portalled')
    fireEvent.touchStart(el, { touches: [{ clientX: 100, clientY: 100 }] })
    fireEvent.touchEnd(el, { changedTouches: [{ clientX: 100, clientY: 260 }] })
    expect(props.runCommand).not.toHaveBeenCalled()
  })

  it('does not treat a right-edge drag on it as the outline swipe', async () => {
    setup({ editor: portalled() })
    await act(async () => {})
    const el = screen.getByText('portalled')
    Object.defineProperty(window, 'innerWidth', { value: 400, configurable: true })
    fireEvent.touchStart(el, { touches: [{ clientX: 398, clientY: 300 }] })
    fireEvent.touchEnd(el, { changedTouches: [{ clientX: 250, clientY: 300 }] })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes an open image lightbox on system Back, staying in the note', async () => {
    const onClose = vi.fn()
    setup({ editor: <ImageLightbox src="a.png" alt="a" onClose={onClose} /> })
    await act(async () => {})
    act(() => press())
    expect(onClose).toHaveBeenCalled()
    expect(useWorkspaceStore.getState().activeTab).toBe('/ws/a.md')
  })
})

describe('MobileShell outline sheet', () => {
  const openNote = () => useWorkspaceStore.setState({ activeTab: '/ws/a.md', openTabs: ['/ws/a.md'], path: '/ws' })

  it('opens from the top bar and lists headings and backlinks', async () => {
    openNote()
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Outline and backlinks' }))
    expect(screen.getByRole('button', { name: 'Intro' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Details' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Linker' })).toBeInTheDocument()
  })

  it('opens from a right-edge swipe and closes on system Back', async () => {
    openNote()
    const { container } = setup()
    await act(async () => {})
    const shell = container.querySelector('.mobile-shell') as Element
    Object.defineProperty(window, 'innerWidth', { value: 400, configurable: true })
    fireEvent.touchStart(shell, { touches: [{ clientX: 398, clientY: 300 }] })
    fireEvent.touchEnd(shell, { changedTouches: [{ clientX: 250, clientY: 300 }] })
    expect(screen.getByRole('dialog', { name: 'Outline and backlinks' })).toBeInTheDocument()
    act(() => press())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(useWorkspaceStore.getState().activeTab).toBe('/ws/a.md')
  })

  it('opens a backlink and closes the sheet', async () => {
    openNote()
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Outline and backlinks' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Linker' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(useWorkspaceStore.getState().activeTab).toBe('/ws/b.md')
  })

  it('is not offered on a canvas', () => {
    useWorkspaceStore.setState({ activeTab: '/ws/c.canvas', openTabs: ['/ws/c.canvas'] })
    setup()
    expect(screen.queryByRole('button', { name: 'Outline and backlinks' })).not.toBeInTheDocument()
  })
})
