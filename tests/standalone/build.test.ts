/**
 * `comparanda build` (#114, ADR-0017 clause 6): one analysis in, one HTML file
 * out, which opens from `file://` and renders the messy fixture completely.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { chromium, type Browser } from 'playwright';

import { buildStandalone, MAILING_NOTE, type BuildResult } from '../../src/build/index.js';
import { Analysis, SCHEMA_VERSION } from '../../src/core/schema/analysis.js';
import { ANALYSIS_ELEMENT_ID } from '../../src/standalone/contract.js';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const relocationJson = JSON.parse(await readFile(join(repo, 'examples', 'relocation.json'), 'utf8'));
const relocation = Analysis.parse(relocationJson);

let dir: string;
let built: BuildResult;
let browser: Browser;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'comparanda-standalone-test-'));
  built = await buildStandalone(relocationJson);
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  await rm(dir, { recursive: true, force: true });
});

describe('a temp dir reached through a symlink (#319)', () => {
  // macOS keeps its temp dir at /var/folders -> /private/var/folders; os.tmpdir() reads TMPDIR on
  // every call, so a symlinked TMPDIR reproduces that on any platform.
  it('still builds', async () => {
    const real = await mkdtemp(join(tmpdir(), 'comparanda-real-'));
    const link = `${real}-link`;
    await symlink(real, link, 'dir');
    const before = process.env.TMPDIR;
    process.env.TMPDIR = link;
    try {
      const again = await buildStandalone(relocationJson);
      expect(again.html).toContain(ANALYSIS_ELEMENT_ID);
    } finally {
      if (before === undefined) delete process.env.TMPDIR;
      else process.env.TMPDIR = before;
      await rm(link, { force: true });
      await rm(real, { recursive: true, force: true });
    }
  }, 60_000);
});

describe('a document from the version before (#307)', () => {
  it('is carried forward and built, and the page inlines the document at the current version', async () => {
    const v1 = JSON.parse(await readFile(join(repo, 'tests', 'fixtures', 'languages.v1.json'), 'utf8'));
    expect(v1.schemaVersion).toBe(1);
    const page = await buildStandalone(v1);
    expect((inlinedAnalysis(page.html) as { schemaVersion: number }).schemaVersion).toBe(SCHEMA_VERSION);
  }, 60_000);
});

/** The JSON inlined in a built page, parsed. */
function inlinedAnalysis(html: string): unknown {
  const m = html.match(new RegExp(`<script type="application/json" id="${ANALYSIS_ELEMENT_ID}">([\\s\\S]*?)</script>`));
  expect(m, 'the page carries the analysis element').toBeTruthy();
  return JSON.parse(m![1]!);
}

/** Open a page from file://, and report what it rendered and what it asked the network for. */
async function open(html: string, name: string) {
  const file = join(dir, name);
  await writeFile(file, html);
  const page = await browser.newPage();
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  await page.waitForSelector('table, [role="alert"]', { timeout: 10_000 });
  const cells = await page.locator('tbody td').allTextContents();
  const alert = await page.locator('[role="alert"]').allTextContents();
  await page.close();
  return { cells, alert, errors, offPage: requests.filter((u) => u !== pathToFileURL(file).href) };
}

describe('the built file', () => {
  it('is one file: every script and style inline, nothing referenced by URL', () => {
    expect(built.html).not.toMatch(/<script[^>]*\ssrc=/);
    expect(built.html).not.toMatch(/<link[^>]*\shref=/);
    expect(built.html).not.toMatch(/\b(?:src|href)="(?!data:)[^"#]/);
    expect(built.bytes).toBe(Buffer.byteLength(built.html));
    expect(built.gzipBytes).toBeLessThan(built.bytes);
  });

  it('carries the analysis as readable JSON, verbatim: the document as given, not the parsed copy', () => {
    expect(inlinedAnalysis(built.html)).toEqual(relocationJson);
  });

  it('opens from file:// and renders the messy fixture completely, asking the network for nothing', async () => {
    const { cells, alert, errors, offPage } = await open(built.html, 'relocation.html');
    expect(errors).toEqual([]);
    expect(alert).toEqual([]);
    expect(cells).toHaveLength(relocation.alternatives.length * relocation.criteria.length);
    for (const text of cells) expect(text.trim()).not.toBe('');
    expect(offPage).toEqual([]);
  });

  it('a page whose data is damaged says so, rather than showing nothing', async () => {
    const damaged = built.html.replace(`id="${ANALYSIS_ELEMENT_ID}">{`, `id="${ANALYSIS_ELEMENT_ID}">{oops`);
    const { alert, cells } = await open(damaged, 'damaged.html');
    expect(cells).toHaveLength(0);
    expect(alert.join(' ')).toMatch(/could not be shown/);
  });
});

describe('views kept in the file (#384, ADR-0007 clause 3)', () => {
  /** The saved-views panel of a page opened from file://, and what the first row header reads before and after showing the locked view. */
  async function panel() {
    const file = join(dir, 'views.html');
    await writeFile(file, built.html);
    const page = await browser.newPage();
    await page.goto(pathToFileURL(file).href);
    await page.waitForSelector('table');
    return page;
  }

  it('the lock travels in the mailed file: the page lists the locked view and the shared one, and refuses to change either', async () => {
    const kept = (inlinedAnalysis(built.html) as { savedViews: { id: string; mode: string }[] }).savedViews;
    expect(kept.map((v) => [v.id, v.mode])).toEqual([['v-flipped', 'locked'], ['v-tour', 'shared']]);
    const page = await panel();
    const text = await page.locator('section.comparanda-saved-views').innerText();
    expect(text).toContain('Criteria as rows (locked)');
    expect(text).toContain('Start here (shared)');
    const unlock = page.locator('section.comparanda-saved-views').getByRole('button', { name: 'Unlock' });
    expect(await unlock.getAttribute('aria-disabled')).toBe('true');
    expect(text).toMatch(/does not accept updates/);
    await page.close();
  }, 60_000);

  it('showing the locked view arranges the matrix as it was saved: criteria become the rows', async () => {
    const page = await panel();
    const rowHeads = () => page.locator('tbody th').allTextContents();
    const before = await rowHeads();
    await page.getByRole('button', { name: 'Show “Criteria as rows”' }).click();
    await page.waitForFunction((n) => document.querySelectorAll('tbody tr').length !== n, before.length);
    const after = await rowHeads();
    expect(after).not.toEqual(before);
    expect(after.some((t) => t.includes(relocation.criteria[0]!.label ?? relocation.criteria[0]!.id))).toBe(true);
    await page.close();
  }, 60_000);
});

describe('what goes into the file', () => {
  it('cannot be closed early by a string in the analysis', async () => {
    const hostile = structuredClone(relocationJson);
    hostile.alternatives[0].label = '</script><script>document.title="pwned"</script>';
    const { html } = await buildStandalone(hostile);
    expect(html).not.toContain('</script><script>document.title');
    expect((inlinedAnalysis(html) as { alternatives: { label: string }[] }).alternatives[0]!.label).toBe(hostile.alternatives[0].label);
  });

  it('keeps the title away from Vite\'s HTML transforms', async () => {
    const { html } = await buildStandalone(relocationJson, { title: 'Plans %MODE% & %BASE_URL% <b>' });
    expect(html).toContain('<title>Plans %MODE% &amp; %BASE_URL% &lt;b&gt;</title>');
  });

  it('has one <h1>, the title, in a banner, escaped the same way (#211)', async () => {
    const { html } = await buildStandalone(relocationJson, { title: 'Plans %MODE% & <b>' });
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(/<header><h1 dir="auto" style="[^"]*">Plans %MODE% &amp; &lt;b&gt;<\/h1><\/header>/);
    expect(built.html).toContain(`>${(relocation.title ?? relocation.subject.question).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')}</h1>`);
  });

  it('a blank title is no title: the <title> and the <h1> fall back to the analysis\'s own, never empty (#211)', async () => {
    for (const title of ['', '   ']) {
      const { html } = await buildStandalone(relocationJson, { title, check: 'static' });
      const said = relocation.title ?? relocation.subject.question;
      expect(html).toContain(`<title>${said}</title>`);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${said}</h1>`));
    }
  });

  it('refuses a measure the analysis does not have, rather than building a page that cannot show it', async () => {
    await expect(buildStandalone(relocationJson, { measure: 'nosuchmeasure' })).rejects.toThrow(/"nosuchmeasure" is not a measure/);
    await expect(buildStandalone(relocationJson, { measure: ' ' })).rejects.toThrow(/measure name is empty/);
  });

  it('refuses a page whose entry the bundler dropped', async () => {
    const entry = join(dir, 'inert.js');
    await writeFile(entry, 'export const nothing = 1;\n');
    await expect(buildStandalone(relocationJson, { entry })).rejects.toThrow(/dropped the standalone entry/);
  });

  it('refuses an analysis with validation errors, naming them', async () => {
    const broken = structuredClone(relocationJson);
    broken.cells[0].criterionId = 'no-such-criterion';
    await expect(buildStandalone(broken)).rejects.toThrow(/not valid[\s\S]*cells/);
  });

  it('projects for the reader before inlining: a withheld value is not in the file at all', async () => {
    const cell = relocation.cells.find((c) => c.assertions.some((s) => typeof s.value === 'number' && s.justification))!;
    const secret = cell.assertions.find((s) => typeof s.value === 'number' && s.justification)!;
    const { html } = await buildStandalone(relocationJson, { discloses: (s) => s.id !== secret.id });
    const inlined = Analysis.parse(inlinedAnalysis(html));
    const projected = inlined.cells.flatMap((c) => c.assertions).find((s) => s.id === secret.id)!;
    expect(projected.value).toBeUndefined();
    expect(html).not.toContain(JSON.stringify(secret.justification).slice(1, -1));
  });
});

describe('the shipped build (dist/), when it has been built', () => {
  const cli = join(repo, 'dist', 'cli.js');
  it.runIf(existsSync(cli))('dist/cli.js writes a page that opens from file:// and renders completely', async () => {
    const out = join(dir, 'from-dist.html');
    await promisify(execFile)(process.execPath, [cli, 'build', join(repo, 'examples', 'relocation.json'), '--out', out], { cwd: dir });
    const { cells, errors, offPage } = await open(await readFile(out, 'utf8'), 'from-dist-opened.html');
    expect(errors).toEqual([]);
    expect(cells).toHaveLength(relocation.alternatives.length * relocation.criteria.length);
    expect(offPage).toEqual([]);
  });

  // The shipped entry is one pre-bundled module; its manifest is what lets the budget see inside it (#116).
  const shippedEntry = join(repo, 'dist', 'standalone', 'main.js');
  it.runIf(existsSync(shippedEntry))('the shipped entry is charged per package, not all to comparanda', async () => {
    expect(existsSync(join(repo, 'dist', 'standalone', 'main.packages.json')), 'tsup wrote the package manifest').toBe(true);
    const { budget } = await buildStandalone(relocationJson, { entry: shippedEntry });
    const packages = budget.contributions.map((c) => c.package);
    expect(packages).toEqual(expect.arrayContaining(['comparanda', 'preact', 'zod']));
    expect(budget.contributions.find((c) => c.package === 'preact')!.bytes).toBeGreaterThan(0);
  });
});

describe('the page is the production page under any NODE_ENV', () => {
  it('carries no development JSX source locations, so no local file path, under NODE_ENV=development', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    try {
      const { html } = await buildStandalone(relocation, { check: 'static' });
      expect(html).not.toMatch(/fileName:\s*"\//);
      expect(html).not.toContain(repo);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('the command', () => {
  it('writes the page and prints its size', async () => {
    const out = join(dir, 'from-cli.html');
    const { stdout } = await promisify(execFile)(
      process.execPath, [join(repo, 'node_modules', 'tsx', 'dist', 'cli.mjs'), join(repo, 'src', 'cli.ts'),
        'build', join(repo, 'examples', 'relocation.json'), '--out', out],
      { cwd: dir },
    );
    expect(stdout).toMatch(/kB raw, .* kB gzipped/);
    // The shell, against the budget (#116); a reservation, when one is held, is added to it.
    expect(stdout).toMatch(/the page without the analysis: [\d.]+ kB, of a 214\.0 kB budget/);
    expect(Analysis.parse(inlinedAnalysis(await readFile(out, 'utf8')))).toEqual(relocation);
    // Every successful build says the file may be refused as an attachment, and what to do instead (#118).
    expect(stdout).toContain(MAILING_NOTE);
    expect(MAILING_NOTE).toMatch(/zip.*link/);
  });
  const run = (...extra: string[]) => promisify(execFile)(
    process.execPath, [join(repo, 'node_modules', 'tsx', 'dist', 'cli.mjs'), join(repo, 'src', 'cli.ts'),
      'build', join(repo, 'examples', 'relocation.json'), '--out', join(dir, 'labelled.html'), '--check', 'static', ...extra],
    { cwd: dir },
  );

  it('warns, with counts, that labelled assertions are inlined (#207)', async () => {
    const { stderr } = await run();
    expect(stderr).toMatch(/warning: .*household-finances \(2\).*--withhold-label/);
  });

  it('--withhold-label withholds them and stops warning (#207)', async () => {
    const { stderr } = await run('--withhold-label', 'household-finances');
    expect(stderr).not.toMatch(/household-finances/);
    const built = Analysis.parse(inlinedAnalysis(await readFile(join(dir, 'labelled.html'), 'utf8')));
    const rent = built.cells.flatMap((c) => c.assertions).find((a) => a.id === 'a-rent-tai-ana')!;
    expect(rent.value).toBeUndefined();
  });
});
