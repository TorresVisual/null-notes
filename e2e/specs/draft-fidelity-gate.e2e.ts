import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { browser, expect } from '@wdio/globals'
import { fixtureWorkspace } from '../fixtureWorkspace.js'
import { screenshot } from '../screenshot.js'

const slidesPath = join(fixtureWorkspace, 'Gate Slides.md')
const draftPath = join(fixtureWorkspace, 'Gate Draft.md')

// Waits for an enabled element with exactly this text, then clicks it in the page.
async function clickByText(selector: string, text: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (sel, t) => {
          const el = Array.from(document.querySelectorAll(sel)).find((e) => e.textContent?.trim().replace(/.md$/, '') === t)
          if (!(el instanceof HTMLElement) || (el instanceof HTMLButtonElement && el.disabled)) return false
          el.click()
          return true
        },
        selector,
        text,
      ),
    { timeout: 15000, timeoutMsg: `nothing to click: ${selector} "${text}"` },
  )
}

async function isDisabled(label: string): Promise<boolean> {
  return browser.execute((t) => {
    const el = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === t)
    return !(el instanceof HTMLButtonElement) || el.disabled
  }, label)
}

describe('draft approval gate', () => {
  it('blocks Approve note on an unresolved fidelity flag until it is overridden, and records the override', async () => {
    rmSync(draftPath, { force: true })
    writeFileSync(slidesPath, '# Gate Slides\n\n<!--s1-->\nThe bound is 42 steps.\n')
    writeFileSync(draftPath, '---\nstatus: draft\nslides: Gate Slides\n---\n\n# Gate\n\n<!--s1-->\nThe bound is small.\n')

    await clickByText('.tree-label', 'Gate Draft')
    await clickByText('button', 'Review draft')
    await clickByText('button', 'Approve')

    await browser.waitUntil(
      async () => browser.execute(() => document.body.textContent?.includes('Check · s1 · number: 42') ?? false),
      { timeout: 15000, timeoutMsg: 'the number flag never appeared in the section' },
    )
    expect(await isDisabled('Approve note')).toBe(true)
    await screenshot('draft-fidelity-flag')

    await clickByText('button', 'Override')
    await browser.waitUntil(async () => !(await isDisabled('Approve note')), {
      timeout: 5000,
      timeoutMsg: 'overriding the flag never enabled Approve note',
    })
    await clickByText('button', 'Approve note')

    await browser.waitUntil(() => readFileSync(draftPath, 'utf-8').includes('status: approved'), {
      timeout: 10000,
      timeoutMsg: 'the note was never approved on disk',
    })
    expect(readFileSync(draftPath, 'utf-8')).toContain('check:s1:number:42')
  })
})
