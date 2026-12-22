#!/usr/bin/env node
// Does the package, as published, work from a clean machine (#119)? Packs the built tree, installs
// the tarball into an empty project with none of this repository's files, and runs the README's
// first example's imports and validation from there: the core on its own, then the view with the one peer it needs.
// Run after `pnpm build`.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const project = mkdtempSync(join(tmpdir(), 'comparanda-install-'));
const run = (command, args, cwd = project) => execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

run('pnpm', ['pack', '--pack-destination', project], root);
const tarball = readdirSync(project).find((name) => name.endsWith('.tgz'));
writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'clean', private: true, type: 'module' }));
run('npm', ['install', '--no-audit', '--no-fund', `./${tarball}`]);
copyFileSync(join(root, 'examples', 'languages.json'), join(project, 'analysis.json'));

writeFileSync(
  join(project, 'example.mjs'),
  `import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Analysis, validateAnalysis } from 'comparanda';
import { inMemoryAnalysisSource } from 'comparanda/store';

const json = JSON.parse(readFileSync('analysis.json', 'utf8'));
const errors = validateAnalysis(json).problems.filter((p) => p.severity === 'error');
if (errors.length) throw new Error(JSON.stringify(errors));
const analysis = Analysis.parse(json);
if (!analysis.alternatives.length) throw new Error('the example parsed to nothing');
if (typeof inMemoryAnalysisSource !== 'function') throw new Error('a subpath export is missing');
if (typeof createRequire(import.meta.url)('comparanda').validateAnalysis !== 'function') throw new Error('require() does not work');
`,
);
run('node', ['example.mjs']);
// The view is on Preact, an optional peer the README says to install with it.
run('npm', ['install', '--no-audit', '--no-fund', 'preact']);
writeFileSync(join(project, 'view.mjs'), "import { mountMatrix } from 'comparanda/view';\nif (typeof mountMatrix !== 'function') throw new Error('no mountMatrix');\n");
run('node', ['view.mjs']);
if (!run('npx', ['--no-install', 'comparanda', '--help']).includes('build')) throw new Error('the CLI printed no usage');
console.log(`a clean install works (${tarball}, in ${project})`);
