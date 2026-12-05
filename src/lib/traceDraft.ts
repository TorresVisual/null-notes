import { runStepLang, StepLangError } from './stepLang'
import { checkTrace } from './traceInvariants'
import type { TraceCheck } from './traceInvariants'
import { parseFrames } from './tracePlayer'

export type TraceDraftResult = { ok: true; trace: string } | { ok: false; problems: string[] }

const fail = (...problems: string[]): TraceDraftResult => ({ ok: false, problems })

/**
 * Turns the model's step-language draft into the trace text of an algorithm block,
 * or the reasons it must not be offered. The draft is untrusted: the program only
 * runs in our interpreter, and the trace must pass its line and invariant checks.
 */
export function traceFromDraft(draft: unknown, pseudocode: string): TraceDraftResult {
  const d = draft as { program?: unknown; entry?: unknown; input?: unknown; checks?: unknown } | null
  if (
    !d ||
    typeof d.program !== 'string' ||
    typeof d.entry !== 'string' ||
    typeof d.input !== 'object' ||
    d.input === null ||
    Array.isArray(d.input) ||
    !Array.isArray(d.checks)
  ) {
    return fail('the draft is malformed')
  }
  let frames
  try {
    frames = runStepLang(d.program, d.input as Record<string, unknown>, d.entry)
  } catch (e) {
    if (e instanceof StepLangError) return fail(`the program failed: ${e.message}`)
    throw e
  }
  if (frames.length === 0) return fail('the program recorded no steps')
  const lines = [JSON.stringify({ check: d.checks }), ...frames.map((f) => JSON.stringify(f))]
  const trace = lines.join('\n')
  const problems = checkTrace(parseFrames(trace), {}, pseudocode.split('\n').length, d.checks as TraceCheck[])
  return problems.length > 0 ? fail(...problems) : { ok: true, trace }
}
