// Spike #288: concept granularity. Usage: node run.mjs [model]
// Per lecture (WTH2 German, con2026 Number Representation English) x 3 granularities, one call each over the whole slide text.
// Writes out/<lecture>.<granularity>.json and out/<lecture>.md (the three lists side by side for rating).
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const slidesDir = join(here, '..', '..', '..', 'notes', 'lecture_slides');
const LECTURES = [['WTH2.pdf', 'German'], ['con2026_02_Number_Representation.pdf', 'English']];
const model = process.argv[2] ?? 'haiku';
const cwd = join(tmpdir(), 'spk288');
mkdirSync(cwd, { recursive: true });
mkdirSync(join(here, 'out'), { recursive: true });

const GRAN = {
  coarse: 'COARSE: one concept per major topic of the lecture, something a student would give a lecture section or chapter heading. Typically 5-8 concepts.',
  medium: 'MEDIUM: one concept per definition, theorem, rule, method or named technique that an exam question could be about on its own. Typically 15-25 concepts.',
  fine: 'FINE: one concept per single testable fact, formula, step, example result or distinction. Typically 40-80 concepts.',
};
const SCHEMA = { type: 'object', properties: { concepts: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, definition: { type: 'string', description: 'one sentence, from the slides only' }, slides: { type: 'array', items: { type: 'integer' } }, requires: { type: 'array', items: { type: 'string' }, description: 'names of other concepts in this list needed first' } }, required: ['name', 'definition', 'slides', 'requires'] } } }, required: ['concepts'] };

const run = (prompt) => new Promise((resolve) => {
  const args = ['-p', '--model', model, '--output-format', 'json', '--tools', '', '--disable-slash-commands', '--setting-sources', 'project', '--no-session-persistence', '--system-prompt', 'Answer exactly in the requested format.', '--json-schema', JSON.stringify(SCHEMA)];
  const p = spawn('claude', args, { cwd, shell: false, windowsHide: true });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.on('close', () => { try { const j = JSON.parse(out); resolve({ data: j.structured_output, cost: j.total_cost_usd ?? 0, err: j.structured_output ? null : j.result }); } catch { resolve({ data: null, cost: 0, err: 'unparsable' }); } });
  p.stdin.end(prompt);
});

for (const [pdf, language] of LECTURES) {
  const pages = Number(spawnSync('pdfinfo', [join(slidesDir, pdf)], { encoding: 'utf8' }).stdout.match(/Pages:\s+(\d+)/)[1]);
  const text = Array.from({ length: pages }, (_, i) => `SLIDE ${i + 1}:\n${spawnSync('pdftotext', ['-enc', 'UTF-8', '-layout', '-f', String(i + 1), '-l', String(i + 1), join(slidesDir, pdf), '-'], { encoding: 'utf8' }).stdout.trim()}`).join('\n\n');
  const tag = basename(pdf, '.pdf');
  const results = await Promise.all(Object.entries(GRAN).map(async ([g, rule]) => [g, await run(`Extract the concepts a student must master from this lecture, for a mastery tracker. Granularity: ${rule} Write names and definitions in ${language}. Use only what the slides say. Each concept needs the slide numbers it comes from and which other listed concepts it requires. Skip agenda, title and course-admin slides.\n\n${text}`)]));
  let md = `# ${tag}\n`;
  for (const [g, r] of results) {
    writeFileSync(join(here, 'out', `${tag}.${g}.json`), JSON.stringify(r.data, null, 1));
    const cs = r.data?.concepts ?? [];
    console.log(`${tag} ${g}: ${cs.length} concepts, ${r.err ? 'ERR ' + r.err : 'ok'}, $${r.cost.toFixed(4)}`);
    md += `\n## ${g} (${cs.length})\n\n${cs.map((c) => `- **${c.name}** (${c.slides.join(', ')}): ${c.definition}${c.requires.length ? ` _needs: ${c.requires.join('; ')}_` : ''}`).join('\n')}\n`;
  }
  writeFileSync(join(here, 'out', `${tag}.md`), md);
}
