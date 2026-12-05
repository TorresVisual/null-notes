import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { browser, expect } from '@wdio/globals'
import { fixtureWorkspace } from '../fixtureWorkspace.js'
import { screenshot } from '../screenshot.js'

const NOTE = join(fixtureWorkspace, 'Algorithm Sort.md')
const FRAMES = [
  { at: 'start', vars: { a: [3, 1, 2] } },
  { at: 'compare', vars: { a: [3, 1, 2], compare: [0, 1] } },
  { at: 'swap', vars: { a: [1, 3, 2], swap: [0, 1] } },
  { at: 'compare', vars: { a: [1, 3, 2], compare: [1, 2] } },
  { at: 'swap', vars: { a: [1, 2, 3], swap: [1, 2] } },
  { at: 'done', vars: { a: [1, 2, 3] } },
]
const TRACE = [
  { map: { start: 1, compare: 4, swap: 5, done: 6 } },
  { check: [{ kind: 'permutation', var: 'a' }, { kind: 'sorted', var: 'a' }] },
  ...FRAMES,
]
  .map((r) => JSON.stringify(r))
  .join('\n')
const CODE = ['bubbleSort(a)', '  for i = n-1 down to 1', '    for j = 0 to i-1', '      if a[j] > a[j+1]', '        swap a[j], a[j+1]', '  return a'].join('\n')
const MARKDOWN = `# Sorting\n\n\`\`\`algorithm\n${CODE}\n--- trace\n${TRACE}\n\`\`\`\n`

async function clickInPage(selector: string, contains?: string): Promise<void> {
  await browser.execute(
    (sel, needle) => {
      const el = Array.from(document.querySelectorAll(sel)).find((e) => !needle || e.textContent === needle)
      if (!(el instanceof HTMLElement)) throw new Error(`${sel} ${needle ?? ''} not found`)
      el.click()
    },
    selector,
    contains,
  )
}

const counter = () => browser.execute(() => document.querySelector('.trace-player-controls span')?.textContent ?? '')
const bars = () =>
  browser.execute(() => document.querySelectorAll('.trace-player-bar').length)

describe('algorithm block', () => {
  it('plays a bubble sort to a sorted array and leaves the note text untouched', async () => {
    rmSync(NOTE, { force: true })
    writeFileSync(NOTE, MARKDOWN)

    await browser.waitUntil(
      () => browser.execute(() => Array.from(document.querySelectorAll('.tree-label')).some((el) => el.textContent === 'Algorithm Sort')),
      { timeout: 15000, timeoutMsg: 'the note never appeared in the sidebar tree' },
    )
    await clickInPage('.tree-label', 'Algorithm Sort')
    await browser.waitUntil(() => browser.execute(() => !!document.querySelector('.algorithm-block .trace-player')), {
      timeout: 15000,
      timeoutMsg: 'the algorithm block never rendered a player',
    })

    expect(await bars()).toBe(3)
    expect(await counter()).toMatch(/^1 \/ \d+$/)
    const total = Number((await counter()).split('/')[1])

    await clickInPage('button[aria-label="Next step"]')
    expect(await counter()).toBe(`2 / ${total}`)

    await clickInPage('button[aria-label="Play"]')
    await browser.waitUntil(async () => (await counter()) === `${total} / ${total}`, {
      timeout: 30000,
      timeoutMsg: 'the sort never played to its last frame',
    })

    const last = await browser.execute(() =>
      Array.from(document.querySelectorAll('.trace-player-vars span')).find((s) => s.textContent?.startsWith('a = '))?.textContent,
    )
    expect(last).toBe('a = [1,2,3]')
    await screenshot('algorithm-block-sorted')

    expect(readFileSync(NOTE, 'utf-8')).toBe(MARKDOWN)
  })
})
