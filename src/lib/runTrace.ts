const MARK = '@@trace '
const TRACE_MARKER = '--- trace'
const STEP_CAP = 2000

export function traceUnsupported(language: string): string | null {
  return language === 'python'
    ? null
    : `Tracing needs a line-by-line tracer inside the language, and only Python has one built in. ${language || 'This language'} cannot be traced; paste the logic as Python, or write it as an algorithm block.`
}

const HARNESS = `import sys, json
_CAP = ${STEP_CAP}
_n = 0
def _v(x, d=0):
    if x is None or isinstance(x, (bool, int, str)): return x
    if isinstance(x, float): return x if x == x and abs(x) != float("inf") else repr(x)
    if d < 3:
        if isinstance(x, (list, tuple, set, frozenset)): return [_v(i, d + 1) for i in list(x)[:100]]
        if isinstance(x, dict): return {str(k): _v(i, d + 1) for k, i in list(x.items())[:100]}
    return repr(x)[:60]
def _t(frame, event, arg):
    global _n
    if frame.f_code.co_filename != "<trace>": return None
    if event == "line":
        if _n >= _CAP:
            sys.settrace(None)
            print("[stopped recording after " + str(_CAP) + " steps]")
            return None
        _n += 1
        vs = {k: _v(v) for k, v in frame.f_locals.items() if not k.startswith("_") and not callable(v) and not isinstance(v, type(sys))}
        sys.stderr.write("${MARK}" + json.dumps({"line": frame.f_lineno, "vars": vs}) + "\\n")
    return _t
_code = compile(_SRC, "<trace>", "exec")
sys.settrace(_t)
exec(_code, {"__name__": "__main__"})
sys.settrace(None)
`

export function pythonTraceHarness(source: string): string {
  return `_SRC = ${JSON.stringify(source)}\n${HARNESS}`
}

export function stripTraceLines(text: string): string {
  return text
    .split('\n')
    .filter((l) => !l.startsWith(MARK))
    .join('\n')
}

export type TraceBuild = { ok: true; source: string } | { ok: false; reason: string }

export function algorithmFromRun(code: string, stderr: string): TraceBuild {
  if (code.split('\n').includes(TRACE_MARKER)) return { ok: false, reason: `The code contains a "${TRACE_MARKER}" line.` }
  const frames = stderr
    .split(/\r?\n/)
    .filter((l) => l.startsWith(MARK))
    .map((l) => l.slice(MARK.length))
  if (frames.length === 0) return { ok: false, reason: 'The run recorded no steps.' }
  return { ok: true, source: `${code}\n${TRACE_MARKER}\n${frames.join('\n')}` }
}
