// Runs the four checks (types, lint, tests, build) at the same time and prints a short result.
// Usage: npm run check
import { spawn } from 'node:child_process';

const checks = ['typecheck', 'lint', 'test', 'build'];
const run = (name) => new Promise((resolve) => {
  const started = Date.now();
  let out = '';
  const child = spawn(`npm run -s ${name}`, { shell: true });
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  child.on('close', (code) => resolve({ name, code, out, s: ((Date.now() - started) / 1000).toFixed(1) }));
});

const results = await Promise.all(checks.map(run));
for (const r of results) {
  console.log(`${r.code === 0 ? 'PASS' : 'FAIL'}  ${r.name}  ${r.s} s`);
  if (r.code !== 0) console.log(r.out);
}
const counts = results.find((r) => r.name === 'test').out.replace(/\x1b\[[0-9;]*m/g, '').match(/Tests .*/);
if (counts) console.log(counts[0].trim());
process.exit(results.some((r) => r.code !== 0) ? 1 : 0);
