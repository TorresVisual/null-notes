// Spike #285: redraw one slide's figure as SVG. Usage: node svg1.mjs <pdf> <page> [model]
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const [pdf, page, model = 'haiku'] = process.argv.slice(2);
const dir = join(tmpdir(), 'spk285svg');
mkdirSync(dir, { recursive: true });
spawnSync('pdftoppm', ['-png', '-r', '110', '-f', page, '-l', page, join(here, '..', '..', '..', 'notes', 'lecture_slides', pdf), join(dir, 'p')]);
const png = join(dir, readdirSync(dir).find((f) => f.endsWith('.png')));

const schema = { type: 'object', properties: { svg: { type: 'string' } }, required: ['svg'] };
const args = ['-p', '--model', model, '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--tools', '', '--disable-slash-commands', '--setting-sources', 'project', '--no-session-persistence', '--system-prompt', 'Answer exactly in the requested format.', '--json-schema', JSON.stringify(schema)];
const prompt = 'Redraw the figure on this slide as one self-contained SVG (viewBox, no external references, no scripts). Reproduce its geometry, labels, values, colours and arrows as faithfully as you can; use text elements for every label. Draw only the figure, not the slide title or bullet text.';

const p = spawn('claude', args, { cwd: dir, shell: false, windowsHide: true });
let out = '';
p.stdout.on('data', (d) => { out += d; });
p.on('close', () => {
  const j = JSON.parse(out.split('\n').find((l) => l.includes('"type":"result"')));
  const file = join(here, 'out', `${basename(pdf, '.pdf')}.p${page}.svg`);
  writeFileSync(file, j.structured_output.svg);
  console.log(file, `$${j.total_cost_usd}`);
});
p.stdin.end(JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: readFileSync(png).toString('base64') } }] } }) + '\n');
