import { Extension } from '@tiptap/core'
import type { Editor } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import type { Node as PMNode } from '@tiptap/pm/model'
import { TableMap } from '@tiptap/pm/tables'
import { attachGripDrag } from './tableDrag'
import { deleteHeaderRow, duplicateColumn, duplicateRow, insertRowAboveHeader, moveColumn, moveRow, sortByColumn } from './tableOps'

interface TableInfo {
  pos: number
  node: PMNode
}

function findTables(doc: PMNode): TableInfo[] {
  const tables: TableInfo[] = []
  doc.descendants((node, pos) => {
    if (node.type.name === 'table') {
      tables.push({ pos, node })
      return false
    }
    return true
  })
  return tables
}

// `map.positionAt` is relative to the table's own content; +1 steps past the
// table node's own opening token into that content.
function cellPos(tablePos: number, table: PMNode, row: number, col: number): number {
  return tablePos + 1 + TableMap.get(table).positionAt(row, col, table)
}

type Chain = ReturnType<Editor['chain']>

// Every menu action needs the selection parked on a specific cell first —
// the underlying prosemirror-tables commands (addColumnBefore, deleteRow,
// ...) all read the target row/column off the current CellSelection rather
// than taking an index argument.
function runAtCell(editor: Editor, pos: number, run: (chain: Chain) => Chain): void {
  run(editor.chain().focus().setCellSelection({ anchorCell: pos, headCell: pos })).run()
}

type Align = 'left' | 'center' | 'right' | null

// A CellSelection spanning the top and bottom cell of a column covers every
// cell between them, so setCellAttribute (which applies to a whole
// CellSelection via forEachCell) lands on the entire column in one dispatch.
function setColumnAlign(editor: Editor, tablePos: number, table: PMNode, col: number, align: Align): void {
  const top = cellPos(tablePos, table, 0, col)
  const bottom = cellPos(tablePos, table, table.childCount - 1, col)
  editor
    .chain()
    .focus()
    .setCellSelection({ anchorCell: top, headCell: bottom })
    .setCellAttribute('align', align)
    .run()
}

// Hand-drawn to match lucide-react's own SVG wrapper attributes (24x24
// viewbox, 2px round stroke) so these read as the same icon family the rest
// of the toolbar uses via lucide-react (see toolbar/InsertGroup.tsx) — this
// file builds plain DOM inside a ProseMirror plugin view, so it can't render
// React components directly.
const ICON_PLUS = '<path d="M5 12h14"/><path d="M12 5v14"/>'
const ICON_TRASH =
  '<path d="M3 6h18"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'
const ICON_ALIGN: Record<'left' | 'center' | 'right', string> = {
  left: '<path d="M21 6H3"/><path d="M15 12H3"/><path d="M17 18H3"/>',
  center: '<path d="M21 6H3"/><path d="M17 12H7"/><path d="M19 18H5"/>',
  right: '<path d="M21 6H3"/><path d="M21 12H9"/><path d="M21 18H7"/>',
}
const ICON_ARROW_LEFT = '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>'
const ICON_ARROW_RIGHT = '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>'
const ICON_ARROW_UP = '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>'
const ICON_ARROW_DOWN = '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>'
const ICON_COPY =
  '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>'
const ICON_SORT_ASC =
  '<path d="m3 8 4-4 4 4"/><path d="M7 4v16"/><path d="M11 12h4"/><path d="M11 16h7"/><path d="M11 20h10"/>'
const ICON_SORT_DESC =
  '<path d="m3 16 4 4 4-4"/><path d="M7 20V4"/><path d="M11 4h10"/><path d="M11 8h7"/><path d="M11 12h4"/>'

function svgIcon(inner: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '2.5')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  // `inner` is always one of this file's own hardcoded ICON_* constants,
  // never note-derived text.
  // eslint-disable-next-line no-unsanitized/property
  svg.innerHTML = inner
  return svg
}

function iconButton(className: string, label: string, iconInner: string, onActivate: () => void): HTMLButtonElement {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = className
  el.setAttribute('aria-label', label)
  el.title = label
  el.appendChild(svgIcon(iconInner))
  // mousedown + preventDefault (not click) so the browser never moves focus
  // or the DOM selection out of the table before the handler runs.
  el.addEventListener('mousedown', (event) => {
    event.preventDefault()
    onActivate()
  })
  return el
}

function menuItem(
  label: string,
  action: string,
  iconInner: string,
  onActivate: () => void,
  { danger = false, disabled = false } = {},
): HTMLButtonElement {
  const el = document.createElement('button')
  el.type = 'button'
  el.disabled = disabled
  el.dataset.action = action
  if (danger) el.className = 'danger'
  el.appendChild(svgIcon(iconInner))
  el.appendChild(document.createTextNode(label))
  el.addEventListener('mousedown', (event) => {
    event.preventDefault()
    onActivate()
  })
  return el
}

// The table wrapper scrolls horizontally, which clips anything hanging below
// a short table — and these menus are taller than a two-row table. Fixed
// positioning lets the panel escape that clip. A transformed ancestor would
// make "fixed" mean "relative to that ancestor", so the panel is first parked
// at the viewport origin and the offset it actually lands at is subtracted.
function placeMenuPanel(details: HTMLDetailsElement, axis: 'col' | 'row'): void {
  const grip = details.querySelector('summary')
  const panel = details.querySelector('.table-menu-panel')
  if (!grip || !(panel instanceof HTMLElement)) return
  panel.style.transform = 'none'
  panel.style.position = 'fixed'
  panel.style.left = '0px'
  panel.style.top = '0px'
  const origin = panel.getBoundingClientRect()
  const r = grip.getBoundingClientRect()
  const left = axis === 'col' ? r.left + r.width / 2 - origin.width / 2 : r.right + 2
  const top = axis === 'col' ? r.bottom + 2 : r.top
  const maxLeft = window.innerWidth - origin.width - 8
  const maxTop = window.innerHeight - origin.height - 8
  panel.style.left = `${Math.max(8, Math.min(left, maxLeft)) - origin.left}px`
  panel.style.top = `${Math.max(8, Math.min(top, maxTop)) - origin.top}px`
}

// Only one grip menu open at a time, Notion-style — opening one closes any
// other already open in this table's controls.
function closeOtherMenus(container: HTMLElement, except: HTMLDetailsElement): void {
  container.querySelectorAll('details[open]').forEach((el) => {
    if (el !== except && el instanceof HTMLDetailsElement) el.open = false
  })
}

// Tints the targeted column/row with a JS-drawn overlay rather than a class
// on the th/td themselves — those are ProseMirror-owned content nodes, and
// mutating their attributes directly outside a transaction fights
// ProseMirror's own DOM reconciliation (it can resync/replace the node from
// under us). `owner` tags which menu drew the current overlay: a menu's
// close only clears it if it's still the one showing, so a delayed close
// from a menu that just lost focus (see closeOtherMenus) can't erase the
// overlay the newly-opened menu already drew this tick.
function clearHighlightIfOwner(controls: HTMLElement, owner: string): void {
  const el = controls.querySelector(':scope > .table-highlight')
  if (el instanceof HTMLElement && el.dataset.owner === owner) el.remove()
}

function showHighlight(controls: HTMLElement, owner: string, rect: { left: number; top: number; width: number; height: number }): void {
  controls.querySelector(':scope > .table-highlight')?.remove()
  const overlay = document.createElement('div')
  overlay.className = 'table-highlight'
  overlay.dataset.owner = owner
  overlay.style.left = `${rect.left}px`
  overlay.style.top = `${rect.top}px`
  overlay.style.width = `${rect.width}px`
  overlay.style.height = `${rect.height}px`
  controls.appendChild(overlay)
}

function showColumnHighlight(wrapper: HTMLElement, controls: HTMLElement, col: number): void {
  const wrapperRect = wrapper.getBoundingClientRect()
  const rects = Array.from(wrapper.querySelectorAll(':scope > table > tbody > tr'))
    .map((row) => row.children[col])
    .filter((cell): cell is HTMLElement => cell instanceof HTMLElement)
    .map((cell) => cell.getBoundingClientRect())
  if (rects.length === 0) return
  const left = Math.min(...rects.map((r) => r.left)) - wrapperRect.left
  const top = Math.min(...rects.map((r) => r.top)) - wrapperRect.top
  const right = Math.max(...rects.map((r) => r.right)) - wrapperRect.left
  const bottom = Math.max(...rects.map((r) => r.bottom)) - wrapperRect.top
  showHighlight(controls, `col-${col}`, { left, top, width: right - left, height: bottom - top })
}

function showRowHighlight(wrapper: HTMLElement, controls: HTMLElement, row: number): void {
  const wrapperRect = wrapper.getBoundingClientRect()
  const tr = wrapper.querySelectorAll(':scope > table > tbody > tr')[row]
  if (!(tr instanceof HTMLElement)) return
  const r = tr.getBoundingClientRect()
  showHighlight(controls, `row-${row}`, {
    left: r.left - wrapperRect.left,
    top: r.top - wrapperRect.top,
    width: r.width,
    height: r.height,
  })
}

function buildColumnMenu(
  editor: Editor,
  wrapper: HTMLElement,
  controls: HTMLElement,
  getPos: () => number,
  table: PMNode,
  col: number,
): HTMLDetailsElement {
  const align = ((table.firstChild!.child(col).attrs['align'] as Align | undefined) ?? null) as Align

  const details = document.createElement('details')
  details.className = 'table-col-menu'
  details.dataset.colIndex = String(col)

  const summary = document.createElement('summary')
  summary.className = 'table-grip'
  summary.setAttribute('aria-label', `Column ${col + 1} options`)
  details.appendChild(summary)

  const panel = document.createElement('div')
  panel.className = 'context-menu table-menu-panel'
  panel.appendChild(
    menuItem('Insert left', 'insert-left', ICON_PLUS, () => {
      runAtCell(editor, cellPos(getPos(), table, 0, col), (c) => c.addColumnBefore())
    }),
  )
  panel.appendChild(
    menuItem('Insert right', 'insert-right', ICON_PLUS, () => {
      runAtCell(editor, cellPos(getPos(), table, 0, col), (c) => c.addColumnAfter())
    }),
  )
  panel.appendChild(
    menuItem('Move left', 'move-left', ICON_ARROW_LEFT, () => moveColumn(editor, getPos(), table, col, col - 1), {
      disabled: col === 0,
    }),
  )
  panel.appendChild(
    menuItem('Move right', 'move-right', ICON_ARROW_RIGHT, () => moveColumn(editor, getPos(), table, col, col + 1), {
      disabled: col === (table.firstChild?.childCount ?? 0) - 1,
    }),
  )
  panel.appendChild(menuItem('Duplicate', 'duplicate', ICON_COPY, () => duplicateColumn(editor, getPos(), table, col)))
  panel.appendChild(document.createElement('hr'))
  // An explicit left is stored as no alignment: it renders identically and
  // keeps the saved delimiter row a plain `---`.
  for (const choice of ['left', 'center', 'right'] as const) {
    const item = menuItem(
      `Align ${choice}`,
      `align-${choice}`,
      ICON_ALIGN[choice],
      () => setColumnAlign(editor, getPos(), table, col, choice === 'left' ? null : choice),
    )
    const active = (align ?? 'left') === choice
    item.classList.toggle('active', active)
    item.setAttribute('aria-pressed', String(active))
    panel.appendChild(item)
  }
  panel.appendChild(
    menuItem('Sort ascending', 'sort-asc', ICON_SORT_ASC, () => sortByColumn(editor, getPos(), table, col, 'asc')),
  )
  panel.appendChild(
    menuItem('Sort descending', 'sort-desc', ICON_SORT_DESC, () => sortByColumn(editor, getPos(), table, col, 'desc')),
  )
  panel.appendChild(document.createElement('hr'))
  panel.appendChild(
    menuItem(
      'Delete column',
      'delete',
      ICON_TRASH,
      () => {
        runAtCell(editor, cellPos(getPos(), table, 0, col), (c) => c.deleteColumn())
      },
      { danger: true },
    ),
  )
  details.appendChild(panel)

  attachGripDrag({
    grip: summary,
    axis: 'col',
    index: col,
    wrapper,
    controls,
    minGap: 0,
    onDrop: (target) => moveColumn(editor, getPos(), table, col, target),
  })

  const owner = `col-${col}`
  details.addEventListener('toggle', () => {
    if (details.open) {
      closeOtherMenus(controls, details)
      showColumnHighlight(wrapper, controls, col)
      placeMenuPanel(details, 'col')
    } else {
      clearHighlightIfOwner(controls, owner)
    }
  })

  return details
}

function buildRowMenu(
  editor: Editor,
  wrapper: HTMLElement,
  controls: HTMLElement,
  getPos: () => number,
  table: PMNode,
  row: number,
): HTMLDetailsElement {
  const details = document.createElement('details')
  details.className = 'table-row-menu'
  details.dataset.rowIndex = String(row)

  const summary = document.createElement('summary')
  summary.className = 'table-grip'
  summary.setAttribute('aria-label', `Row ${row + 1} options`)
  details.appendChild(summary)

  const panel = document.createElement('div')
  panel.className = 'context-menu table-menu-panel'
  panel.appendChild(
    menuItem('Insert above', 'insert-above', ICON_PLUS, () => {
      if (row === 0) insertRowAboveHeader(editor, getPos(), table)
      else runAtCell(editor, cellPos(getPos(), table, row, 0), (c) => c.addRowBefore())
    }),
  )
  panel.appendChild(
    menuItem('Insert below', 'insert-below', ICON_PLUS, () => {
      runAtCell(editor, cellPos(getPos(), table, row, 0), (c) => c.addRowAfter())
    }),
  )
  if (row > 0) {
    panel.appendChild(
      menuItem('Move up', 'move-up', ICON_ARROW_UP, () => moveRow(editor, getPos(), table, row, row - 1), {
        disabled: row === 1,
      }),
    )
    panel.appendChild(
      menuItem('Move down', 'move-down', ICON_ARROW_DOWN, () => moveRow(editor, getPos(), table, row, row + 1), {
        disabled: row === table.childCount - 1,
      }),
    )
    panel.appendChild(menuItem('Duplicate', 'duplicate', ICON_COPY, () => duplicateRow(editor, getPos(), table, row)))
  }
  panel.appendChild(document.createElement('hr'))
  panel.appendChild(
    menuItem(
      'Delete row',
      'delete',
      ICON_TRASH,
      () => {
        if (row === 0 && deleteHeaderRow(editor, getPos(), table)) return
        runAtCell(editor, cellPos(getPos(), table, row, 0), (c) => c.deleteRow())
      },
      { danger: true },
    ),
  )
  details.appendChild(panel)

  if (row > 0) {
    attachGripDrag({
      grip: summary,
      axis: 'row',
      index: row,
      wrapper,
      controls,
      minGap: 1,
      onDrop: (target) => moveRow(editor, getPos(), table, row, target),
    })
  }

  const owner = `row-${row}`
  details.addEventListener('toggle', () => {
    if (details.open) {
      closeOtherMenus(controls, details)
      showRowHighlight(wrapper, controls, row)
      placeMenuPanel(details, 'row')
    } else {
      clearHighlightIfOwner(controls, owner)
    }
  })

  return details
}

function setHoveredGrips(controls: HTMLElement, col: number, row: number): void {
  controls.querySelectorAll<HTMLElement>('.table-col-menu').forEach((el) => {
    el.classList.toggle('hovered', Number(el.dataset.colIndex) === col)
  })
  controls.querySelectorAll<HTMLElement>('.table-row-menu').forEach((el) => {
    el.classList.toggle('hovered', Number(el.dataset.rowIndex) === row)
  })
}

function positionGrips(wrapper: HTMLElement, controls: HTMLElement): void {
  const wrapperRect = wrapper.getBoundingClientRect()
  const firstRow = wrapper.querySelector(':scope > table > tbody > tr:first-child')
  const cells = firstRow ? Array.from(firstRow.children) : []

  controls.querySelectorAll('.table-col-menu').forEach((menu, i) => {
    const cell = cells[i]
    if (!(menu instanceof HTMLElement) || !(cell instanceof HTMLElement)) return
    const r = cell.getBoundingClientRect()
    menu.style.left = `${r.left - wrapperRect.left + r.width / 2}px`
  })

  const rows = Array.from(wrapper.querySelectorAll(':scope > table > tbody > tr'))
  controls.querySelectorAll('.table-row-menu').forEach((menu, i) => {
    const cell = rows[i]?.firstElementChild
    if (!(menu instanceof HTMLElement) || !(cell instanceof HTMLElement)) return
    const r = cell.getBoundingClientRect()
    menu.style.top = `${r.top - wrapperRect.top + r.height / 2}px`
  })
}

function buildControls(editor: Editor, wrapper: HTMLElement, getPos: () => number, table: PMNode): void {
  wrapper.querySelector(':scope > .table-controls')?.remove()

  const rows = table.childCount
  const cols = table.firstChild?.childCount ?? 0
  if (rows === 0 || cols === 0) return

  const controls = document.createElement('div')
  controls.className = 'table-controls'
  controls.contentEditable = 'false'

  for (let col = 0; col < cols; col++) {
    controls.appendChild(buildColumnMenu(editor, wrapper, controls, getPos, table, col))
  }
  controls.appendChild(
    iconButton('table-append-col', 'Add column', ICON_PLUS, () => {
      runAtCell(editor, cellPos(getPos(), table, 0, cols - 1), (c) => c.addColumnAfter())
    }),
  )

  for (let row = 0; row < rows; row++) {
    controls.appendChild(buildRowMenu(editor, wrapper, controls, getPos, table, row))
  }
  controls.appendChild(
    iconButton('table-append-row', 'Add row', ICON_PLUS, () => {
      runAtCell(editor, cellPos(getPos(), table, rows - 1, 0), (c) => c.addRowAfter())
    }),
  )

  wrapper.appendChild(controls)
  positionGrips(wrapper, controls)
}

interface Built {
  node: PMNode
  pos: number
  controls: Element | null
}

// Rebuilding forces a layout per table, too slow to repeat for every table on
// every keystroke, so a wrapper keeps its controls until its table node changes.
// The handlers read `pos` from the entry, because edits above a table move it.
function renderTableControls(editor: Editor, view: EditorView, built: WeakMap<Element, Built>, onBuild: (wrapper: HTMLElement) => void): void {
  for (const { pos, node } of findTables(view.state.doc)) {
    const dom = view.nodeDOM(pos)
    if (!(dom instanceof HTMLElement)) continue
    const last = built.get(dom)
    if (last?.node === node && last.controls?.parentElement === dom) {
      last.pos = pos
      continue
    }
    const entry: Built = { node, pos, controls: null }
    buildControls(editor, dom, () => entry.pos, node)
    entry.controls = dom.querySelector(':scope > .table-controls')
    built.set(dom, entry)
    onBuild(dom)
  }
}

export const TableControls = Extension.create({
  name: 'tableControls',

  addProseMirrorPlugins() {
    const { editor } = this

    return [
      new Plugin({
        view(editorView) {
          const built = new WeakMap<Element, Built>()
          // A table can change size with no document change (window or pane
          // width, an image loading in a cell), which moves its grips.
          const sizes =
            typeof ResizeObserver === 'undefined'
              ? null
              : new ResizeObserver((entries) => {
                  // One entry per cell: place each table's grips once.
                  const wrappers = new Set(entries.map(({ target }) => target.closest('.tableWrapper')))
                  for (const wrapper of wrappers) {
                    const controls = wrapper?.querySelector(':scope > .table-controls')
                    if (wrapper instanceof HTMLElement && controls instanceof HTMLElement) positionGrips(wrapper, controls)
                  }
                })
          const observeSize = (wrapper: HTMLElement) => {
            // Cells too: columns can shift while the table keeps its size. The
            // grips follow the first row's widths and each row's height.
            const measured = ':scope > table, :scope > table > tbody > tr:first-child > *, :scope > table > tbody > tr > :first-child'
            wrapper.querySelectorAll(measured).forEach((el) => sizes?.observe(el))
          }
          renderTableControls(editor, editorView, built, observeSize)

          // Closes any open grip menu when the user clicks outside it.
          // Capture phase so this runs before a menu item's own mousedown
          // handler; `contains` keeps a click inside an open menu from
          // closing it before that handler fires. Scoped to our own menu
          // classes so it never touches the unrelated content-level
          // <details>/<summary> the Details extension renders.
          const onOutsideClick = (event: MouseEvent) => {
            const target = event.target
            if (!(target instanceof Node)) return
            editorView.dom.querySelectorAll('details.table-col-menu[open], details.table-row-menu[open]').forEach((el) => {
              if (el instanceof HTMLDetailsElement && !el.contains(target)) el.open = false
            })
          }
          document.addEventListener('mousedown', onOutsideClick, true)

          // A grip shows only for the row/column under the pointer. Moving
          // from a cell onto its grip (which sits in the wrapper's padding)
          // keeps the current state; leaving the table clears it.
          const onOver = (event: MouseEvent) => {
            const target = event.target
            if (!(target instanceof Element)) return
            const controls = target.closest('.tableWrapper')?.querySelector(':scope > .table-controls')
            if (!(controls instanceof HTMLElement)) return
            const cell = target.closest('td, th')
            if (cell instanceof HTMLTableCellElement && cell.parentElement instanceof HTMLTableRowElement) {
              setHoveredGrips(controls, cell.cellIndex, cell.parentElement.rowIndex)
            } else if (!target.closest('.table-controls')) {
              setHoveredGrips(controls, -1, -1)
            }
          }
          const onLeave = (event: MouseEvent) => {
            const target = event.target
            if (!(target instanceof Element) || !target.classList.contains('tableWrapper')) return
            if (event.relatedTarget instanceof Node && target.contains(event.relatedTarget)) return
            const controls = target.querySelector(':scope > .table-controls')
            if (controls instanceof HTMLElement) setHoveredGrips(controls, -1, -1)
          }
          editorView.dom.addEventListener('mouseover', onOver)
          editorView.dom.addEventListener('mouseout', onLeave)

          return {
            update(view, prevState) {
              if (!view.state.doc.eq(prevState.doc)) {
                renderTableControls(editor, view, built, observeSize)
              }
            },
            destroy() {
              sizes?.disconnect()
              document.removeEventListener('mousedown', onOutsideClick, true)
              editorView.dom.removeEventListener('mouseover', onOver)
              editorView.dom.removeEventListener('mouseout', onLeave)
            },
          }
        },
      }),
    ]
  },
})
