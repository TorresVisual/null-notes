// Spike #289: local GGUF via llama-server as a provider. Usage: node run.mjs <modelFile> [extra llama-server args...]
// One lecture section per language, medium granularity (same prompt and schema as spike #288), json_schema-constrained.
// Writes out/<model>.json (raw + timings) and out/<model>.md (concept lists for rating against scripts/spikes/288/out).
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const slidesDir = join(here, '..', '..', '..', 'notes', 'lecture_slides');
const SERVER = 'C:/llama.cpp/b12211/llama-server.exe';
const PORT = 8099;
const SECTIONS = [
  ['con2026_02_Number_Representation.pdf', 'English', 6, 34],
  ['WTH2.pdf', 'German', 1, 25],
];
const [modelFile, ...extra] = process.argv.slice(2);
const tag = basename(modelFile, '.gguf');
mkdirSync(join(here, 'out'), { recursive: true });

const RULE = 'MEDIUM: one concept per definition, theorem, rule, method or named technique that an exam question could be about on its own.';
const SCHEMA = { type: 'object', properties: { concepts: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, definition: { type: 'string' }, slides: { type: 'array', items: { type: 'integer' } }, requires: { type: 'array', items: { type: 'string' } } }, required: ['name', 'definition', 'slides', 'requires'] } } }, required: ['concepts'] };

const slideText = (pdf, from, to) => Array.from({ length: to - from + 1 }, (_, i) => `SLIDE ${from + i}:\n${spawnSync('pdftotext', ['-enc', 'UTF-8', '-layout', '-f', String(from + i), '-l', String(from + i), join(slidesDir, pdf), '-'], { encoding: 'utf8' }).stdout.trim()}`).join('\n\n');

const server = spawn(SERVER, ['-m', `C:/Models/${modelFile}`, '--port', String(PORT), '-ngl', '99', '-c', '16384', '--jinja', ...extra], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
let log = '';
server.stderr.on('data', (d) => { log += d; });
const t0 = Date.now();
let up = false;
while (!up && Date.now() - t0 < 300000 && server.exitCode === null) {
  up = await fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok).catch(() => false);
  if (!up) await new Promise((r) => setTimeout(r, 1000));
}
const loadS = (Date.now() - t0) / 1000;
const results = [];
if (up) {
  for (const [pdf, language, from, to] of SECTIONS) {
    const prompt = `Extract the concepts a student must master from this lecture section, for a mastery tracker. Granularity: ${RULE} Write names and definitions in ${language}. Use only what the slides say. Each concept needs the slide numbers it comes from and which other listed concepts it requires. Skip agenda, title and course-admin slides.\n\n${slideText(pdf, from, to)}`;
    const t = Date.now();
    const res = await fetch(`http://127.0.0.1:${PORT}/v1/chat/completions`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'system', content: 'Answer exactly in the requested format.' }, { role: 'user', content: prompt }], response_format: { type: 'json_schema', json_schema: { name: 'concepts', strict: true, schema: SCHEMA } }, temperature: 0.2, max_tokens: 8000, chat_template_kwargs: { enable_thinking: false }, reasoning_effort: 'low' }),
    }).then((r) => r.json()).catch((e) => ({ error: String(e) }));
    const ms = Date.now() - t;
    let data = null, err = null;
    try { data = JSON.parse(res.choices[0].message.content); } catch (e) { err = res.error ? JSON.stringify(res.error) : `unparsable: ${String(res.choices?.[0]?.message?.content).slice(0, 200)}`; }
    results.push({ pdf, language, from, to, ms, promptTokens: res.usage?.prompt_tokens, outTokens: res.usage?.completion_tokens, data, err });
    console.log(`${tag} ${pdf} ${from}-${to}: ${(ms / 1000).toFixed(1)}s, ${res.usage?.prompt_tokens} in / ${res.usage?.completion_tokens} out, ${data ? data.concepts.length + ' concepts' : 'ERR ' + err}`);
  }
}
spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { windowsHide: true });
console.log(`${tag}: load ${loadS.toFixed(1)}s, up=${up}`);
if (!up) console.log(log.split('\n').slice(-15).join('\n'));
writeFileSync(join(here, 'out', `${tag}.json`), JSON.stringify({ model: modelFile, extra, loadS, results }, null, 1));
writeFileSync(join(here, 'out', `${tag}.md`), `# ${tag}\n` + results.map((r) => `\n## ${r.pdf} slides ${r.from}-${r.to} (${(r.ms / 1000).toFixed(1)}s, ${r.outTokens} out tokens)\n\n${r.data ? r.data.concepts.map((c) => `- **${c.name}** (${c.slides.join(', ')}): ${c.definition}${c.requires.length ? ` _needs: ${c.requires.join('; ')}_` : ''}`).join('\n') : 'ERR ' + r.err}\n`).join(''));
