import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ImageLightbox } from './ImageLightbox'

// jsdom lays nothing out, so the stage and image sizes are stubbed.
function open(natural: [number, number] = [1600, 1200], stage: [number, number] = [800, 600]) {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(stage[0])
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(stage[1])
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(natural[0])
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(natural[1])
  // jsdom rejects capturing the pointers of synthetic events.
  vi.spyOn(Element.prototype, 'setPointerCapture').mockImplementation(() => {})
  const onClose = vi.fn()
  render(<ImageLightbox src="a.png" alt="diagram" onClose={onClose} />)
  const image = screen.getByRole('img', { name: 'diagram' }) as HTMLImageElement
  fireEvent.load(image)
  const surface = screen.getByRole('button', { name: 'Zoom' })
  return { image, surface, onClose }
}

// Where the image sits on the stage, and how many screen pixels one of its own covers.
function placed(image: HTMLImageElement, naturalWidth = 1600) {
  // A zero second value is left out of the serialised style.
  const [, x, y = '0'] = /translate\((-?[\d.]+)px(?:, (-?[\d.]+)px)?\)/.exec(image.style.transform) ?? []
  const width = parseFloat(image.style.width)
  return { x: Number(x), y: Number(y), width, scale: width / naturalWidth }
}

function wheel(surface: HTMLElement, deltaY: number, at = { clientX: 400, clientY: 300 }, ctrlKey = false) {
  return fireEvent.wheel(surface, { deltaY, ctrlKey, ...at })
}

// A mouse click without movement.
function click(target: HTMLElement, clientX = 400, clientY = 300) {
  fireEvent.pointerDown(target, { pointerId: 1, button: 0, clientX, clientY })
  fireEvent.pointerUp(target, { pointerId: 1, button: 0, clientX, clientY })
  fireEvent.click(target, { detail: 1, clientX, clientY })
}

function drag(target: HTMLElement, from: [number, number], to: [number, number]) {
  fireEvent.pointerDown(target, { pointerId: 1, button: 0, clientX: from[0], clientY: from[1] })
  fireEvent.pointerMove(target, { pointerId: 1, clientX: to[0], clientY: to[1] })
  fireEvent.pointerUp(target, { pointerId: 1, button: 0, clientX: to[0], clientY: to[1] })
  fireEvent.click(target, { detail: 1, clientX: to[0], clientY: to[1] })
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('ImageLightbox zoom', () => {
  it('opens a large image fitted to the stage', () => {
    const { image } = open()

    expect(placed(image)).toMatchObject({ width: 800, x: 0, y: 0 })
  })

  it('opens a small image at natural size, centred', () => {
    const { image } = open([200, 100])

    expect(placed(image, 200)).toMatchObject({ width: 200, x: 300, y: 250 })
  })

  it('zooms toward the pointer on the wheel, keeping the point under it', () => {
    const { image, surface } = open()

    const passedOn = wheel(surface, -100, { clientX: 200, clientY: 150 })

    const { x, y, scale } = placed(image)
    expect(scale).toBeGreaterThan(0.5)
    expect((200 - x) / scale).toBeCloseTo(400, 0)
    expect((150 - y) / scale).toBeCloseTo(300, 0)
    expect(passedOn).toBe(false)
  })

  it('responds to a touchpad pinch, whose deltas are small, at the rate of the gesture', () => {
    const { image, surface } = open()

    wheel(surface, -10, undefined, true)

    // Chromium reports a pinch as deltaY = -100 * ln(spread).
    expect(placed(image).width).toBeCloseTo(800 * Math.exp(0.1), 0)
  })

  it.each([
    ['a large image', [1600, 1200], 800, 12800],
    ['a small image', [200, 100], 200, 1600],
    ['an image fitted below 10%', [16000, 12000], 800, 128000],
  ] as const)('zooms %s between its fitted size and 800%%', (_, natural, fitted, largest) => {
    const { image, surface } = open([...natural])

    for (let i = 0; i < 60; i++) wheel(surface, -100)
    expect(placed(image).width).toBe(largest)

    for (let i = 0; i < 60; i++) wheel(surface, 100)
    expect(placed(image).width).toBe(fitted)
  })

  it('zooms to 100% at the clicked point, then resets on the next click', () => {
    const { image } = open()

    click(image, 200, 150)
    expect(placed(image)).toMatchObject({ width: 1600, x: -200, y: -150 })

    click(image, 600, 400)
    expect(placed(image)).toMatchObject({ width: 800, x: 0, y: 0 })
  })

  it('zooms to 200% on a click when the fit is already 100%', () => {
    const { image } = open([200, 100])

    click(image)

    expect(placed(image, 200).width).toBe(400)
  })

  it('pans by dragging, without the release counting as a click', () => {
    const { image, onClose } = open()
    click(image)

    drag(image, [400, 300], [450, 320])

    expect(placed(image)).toMatchObject({ width: 1600, x: -350, y: -280 })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('never lets the image be dragged out of view', () => {
    const { image } = open()
    click(image)

    drag(image, [400, 300], [5000, 5000])
    expect(placed(image)).toMatchObject({ x: 0, y: 0 })

    drag(image, [400, 300], [-5000, -5000])
    expect(placed(image)).toMatchObject({ x: -800, y: -600 })
  })

  it('closes on a click on the stage beside the image', () => {
    const { surface, onClose } = open([200, 100])

    click(surface, 10, 10)

    expect(onClose).toHaveBeenCalled()
  })

  it('stays open when a drag is released beside the image', () => {
    const { image, surface, onClose } = open([200, 100])

    fireEvent.pointerDown(image, { pointerId: 1, button: 0, clientX: 400, clientY: 300 })
    fireEvent.pointerMove(surface, { pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(surface, { pointerId: 1, button: 0, clientX: 10, clientY: 10 })
    fireEvent.click(surface, { detail: 1, clientX: 10, clientY: 10 })

    expect(onClose).not.toHaveBeenCalled()
  })

  it('zooms and moves with two fingers', () => {
    const { image, surface, onClose } = open()
    const finger = (pointerId: number, clientX: number) => ({ pointerId, button: 0, clientX, clientY: 300 })

    fireEvent.pointerDown(image, finger(1, 300))
    fireEvent.pointerDown(image, finger(2, 500))
    fireEvent.pointerMove(surface, finger(2, 700))
    fireEvent.pointerUp(surface, finger(2, 700))
    fireEvent.pointerUp(surface, finger(1, 300))
    fireEvent.click(surface, { detail: 1, clientX: 300, clientY: 300 })

    // Twice the spread; the pixel between the fingers follows their midpoint to 500.
    expect(placed(image)).toMatchObject({ width: 1600, x: -300, y: -300 })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('lets a slow pinch from fit add up', () => {
    const { image, surface } = open()
    const finger = (pointerId: number, clientX: number) => ({ pointerId, button: 0, clientX, clientY: 300 })

    fireEvent.pointerDown(image, finger(1, 100))
    fireEvent.pointerDown(image, finger(2, 700))
    // The quarter pixels of a fast touchscreen.
    for (let x = 700.25; x <= 760; x += 0.25) fireEvent.pointerMove(surface, finger(2, x))

    // The spread went from 600 to 660.
    expect(placed(image).width).toBeCloseTo(800 * 1.1, 0)
  })

  it('still zooms on a click when the fit is a hair under 100%', () => {
    const { image } = open([1601, 900], [1600, 900])

    click(image)

    expect(placed(image, 1601).width).toBe(1601)
  })

  it('stays fitted after a larger stage has overtaken the zoom', () => {
    const resizes: Array<() => void> = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resizes.push(callback)
        }
        observe() {}
        disconnect() {}
      },
    )
    const { image } = open([900, 600])
    click(image)
    expect(placed(image, 900).width).toBe(900)
    const resizeTo = (width: number, height: number) => {
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(width)
      vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(height)
      act(() => resizes.forEach((resize) => resize()))
    }

    resizeTo(1000, 700)
    resizeTo(450, 300)

    expect(placed(image, 900).width).toBe(450)
  })

  it('zooms with + and -, pans with the arrows and resets with 0', () => {
    const { image, surface } = open()

    fireEvent.keyDown(surface, { key: '+' })
    expect(placed(image).width).toBe(1000)
    fireEvent.keyDown(surface, { key: '-' })
    expect(placed(image).width).toBe(800)

    fireEvent.keyDown(surface, { key: '=', ctrlKey: true })
    const before = placed(image)
    fireEvent.keyDown(surface, { key: 'ArrowRight' })
    fireEvent.keyDown(surface, { key: 'ArrowDown' })
    expect(placed(image).x).toBeLessThan(before.x)
    expect(placed(image).y).toBeLessThan(before.y)

    fireEvent.keyDown(surface, { key: '0' })
    expect(placed(image)).toMatchObject({ width: 800, x: 0, y: 0 })
  })

  it.each(['{Enter}', ' '])('toggles zoom with %j like a click', async (key) => {
    const { image, surface } = open()
    surface.focus()

    await userEvent.keyboard(key)
    expect(placed(image).width).toBe(1600)

    await userEvent.keyboard(key)
    expect(placed(image).width).toBe(800)
  })

  it('keeps its keys away from app shortcuts', () => {
    const { surface } = open()
    const shortcut = vi.fn()
    window.addEventListener('keydown', shortcut)

    for (const key of ['+', '=', '-', '_', '0', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' ']) {
      fireEvent.keyDown(surface, { key })
      fireEvent.keyDown(surface, { key, ctrlKey: true })
    }

    window.removeEventListener('keydown', shortcut)
    expect(shortcut).not.toHaveBeenCalled()
  })
})
