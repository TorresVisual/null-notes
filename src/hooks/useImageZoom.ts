import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent, SyntheticEvent } from 'react'
import { fitCamera, panBy, zoomAbout } from '../ink/camera'
import type { Camera, Viewport } from '../ink/camera'
import { distanceBetween, wheelZoom, zoomForKey } from '../ink/zoom'
import { wheelPixels } from './useCamera'

// A touchpad pinch arrives as Ctrl+wheel with deltas far smaller than a wheel
// notch; this brings it up to the spread of the fingers.
const PINCH_GAIN = 5
const SMALLEST_WHEEL_NOTCH = 50
// Travel below this is a click or tap with an unsteady hand.
const DRAG_SLOP_PX = 6
const ARROW_PAN_PX = 80
// Absorbs float rounding only: a slow pinch adds up from steps far below 0.1%.
const FIT_TOLERANCE = 1 + 1e-6
const ARROWS: Record<string, [number, number] | undefined> = {
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
}

interface Point {
  x: number
  y: number
}

// Holds one axis of the camera where the image cannot leave the stage: inside it
// when smaller, covering it when larger.
function keepInView(offset: number, imageLength: number, visibleLength: number): number {
  const slack = imageLength - visibleLength
  return Math.min(Math.max(offset, Math.min(0, slack)), Math.max(0, slack))
}

function fitView(image: Viewport, stage: Viewport): Camera {
  return fitCamera({ minX: 0, minY: 0, maxX: image.width, maxY: image.height }, stage, 1, 0)
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

// Zoom and pan for one image on a stage. The camera's world is the image's own
// pixels; a null camera means fitted, so a resized stage refits by itself.
export function useImageZoom(onClickOutside: () => void) {
  const [stage, setStage] = useState<HTMLElement | null>(null)
  const [viewport, setViewport] = useState<Viewport | null>(null)
  const [image, setImage] = useState<Viewport | null>(null)
  const [camera, setCamera] = useState<Camera | null>(null)
  const gesture = useRef({ pointers: new Map<number, Point>(), moved: false, onImage: false })

  const fit = image && viewport ? fitView(image, viewport) : null

  const resolve = useCallback(
    (next: Camera | null): Camera | null => {
      if (!image || !viewport) return null
      const fitted = fitView(image, viewport)
      if (!next || next.scale <= fitted.scale * FIT_TOLERANCE) return fitted
      return {
        x: keepInView(next.x, image.width, viewport.width / next.scale),
        y: keepInView(next.y, image.height, viewport.height / next.scale),
        scale: next.scale,
      }
    },
    [image, viewport],
  )
  // A stage grown past the zoom forgets it, or shrinking again would bring it back.
  if (camera && fit && camera.scale <= fit.scale * FIT_TOLERANCE) setCamera(null)
  const view = resolve(camera)
  const zoomed = view !== null && fit !== null && view.scale > fit.scale

  const apply = useCallback(
    (change: (current: Camera, minScale: number) => Camera) => {
      setCamera((previous) => {
        const current = resolve(previous)
        const fitted = resolve(null)
        if (!current || !fitted) return previous
        const next = resolve(change(current, fitted.scale))
        return next && next.scale > fitted.scale ? next : null
      })
    },
    [resolve],
  )

  const centre = { x: (viewport?.width ?? 0) / 2, y: (viewport?.height ?? 0) / 2 }

  function stagePoint(clientX: number, clientY: number): Point {
    const rect = stage?.getBoundingClientRect()
    return { x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0) }
  }

  const zoomBy = useCallback(
    (at: Point, ratio: number) => apply((current, min) => zoomAbout(current, at.x, at.y, current.scale * ratio, min)),
    [apply],
  )

  function toggle(at: Point) {
    apply((current, min) => {
      if (current.scale > min) return { ...current, scale: min }
      return zoomAbout(current, at.x, at.y, min < 1 ? 1 : 2, min)
    })
  }

  useLayoutEffect(() => {
    if (!stage) return
    // Client sizes ignore the dialog's opening scale animation.
    const measure = () => setViewport({ width: stage.clientWidth, height: stage.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [stage])

  // Not onWheel: React's is passive, and an unprevented Ctrl+wheel zooms the app.
  useEffect(() => {
    if (!stage) return
    const target = stage
    function onWheel(e: WheelEvent) {
      e.preventDefault()
      const rect = target.getBoundingClientRect()
      const delta = wheelPixels(e.deltaY, e.deltaMode, rect.height)
      const gain = e.ctrlKey && Math.abs(delta) < SMALLEST_WHEEL_NOTCH ? PINCH_GAIN : 1
      zoomBy({ x: e.clientX - rect.left, y: e.clientY - rect.top }, wheelZoom(1, delta * gain))
    }
    target.addEventListener('wheel', onWheel, { passive: false })
    return () => target.removeEventListener('wheel', onWheel)
  }, [stage, zoomBy])

  function onPointerDown(e: PointerEvent<HTMLElement>) {
    if (e.button !== 0) return
    const current = gesture.current
    const first = current.pointers.size === 0
    current.moved = !first
    if (first) current.onImage = e.target instanceof HTMLImageElement
    current.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    // Keeps a drag released beside the stage from reading as a click outside.
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  function onPointerMove(e: PointerEvent<HTMLElement>) {
    const { pointers } = gesture.current
    const from = pointers.get(e.pointerId)
    if (!from) return
    const to = { x: e.clientX, y: e.clientY }
    if (!gesture.current.moved && distanceBetween(from, to) < DRAG_SLOP_PX) return
    gesture.current.moved = true
    const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1]
    pointers.set(e.pointerId, to)
    if (!other) {
      apply((current) => panBy(current, to.x - from.x, to.y - from.y))
      return
    }
    const before = midpoint(from, other)
    const after = midpoint(to, other)
    const spread = distanceBetween(from, other)
    const ratio = spread > 0 ? distanceBetween(to, other) / spread : 1
    const at = stagePoint(after.x, after.y)
    apply((current, min) =>
      zoomAbout(panBy(current, after.x - before.x, after.y - before.y), at.x, at.y, current.scale * ratio, min),
    )
  }

  function onPointerEnd(e: PointerEvent<HTMLElement>) {
    gesture.current.pointers.delete(e.pointerId)
  }

  // Acting on `click`, not pointerup: closing on pointerup would let a touch's
  // trailing click land on the note underneath and reopen the viewer.
  function onClick(e: MouseEvent<HTMLElement>) {
    // detail 0 is Enter or Space on the focused stage.
    if (e.detail === 0) return toggle(centre)
    if (gesture.current.moved) return
    if (!gesture.current.onImage) return onClickOutside()
    toggle(stagePoint(e.clientX, e.clientY))
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.altKey) return
    const arrow = ARROWS[e.key]
    const ratio = zoomForKey(e.key, 1)
    // Enter and Space keep their default, which clicks the focused button.
    if (e.key === 'Enter' || e.key === ' ') return e.stopPropagation()
    if (!arrow && ratio === null) return
    e.preventDefault()
    e.stopPropagation()
    if (arrow) apply((current) => panBy(current, arrow[0] * ARROW_PAN_PX, arrow[1] * ARROW_PAN_PX))
    else if (e.key === '0') setCamera(null)
    else zoomBy(centre, ratio ?? 1)
  }

  const imageStyle: CSSProperties | undefined =
    view && image
      ? {
          // Sized rather than scaled, so an SVG is redrawn sharp at any zoom.
          width: image.width * view.scale,
          height: image.height * view.scale,
          maxWidth: 'none',
          maxHeight: 'none',
          transform: `translate(${-view.x * view.scale}px, ${-view.y * view.scale}px)`,
        }
      : undefined

  return {
    zoomed,
    onKeyDown,
    stageProps: {
      ref: setStage,
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      onLostPointerCapture: onPointerEnd,
      onClick,
    },
    imageProps: {
      style: imageStyle,
      draggable: false,
      onLoad: (e: SyntheticEvent<HTMLImageElement>) => {
        const { naturalWidth, naturalHeight } = e.currentTarget
        // An SVG may declare no size of its own; it then takes the stage's.
        setImage({
          width: naturalWidth || stage?.clientWidth || 1,
          height: naturalHeight || stage?.clientHeight || 1,
        })
      },
    },
  }
}
