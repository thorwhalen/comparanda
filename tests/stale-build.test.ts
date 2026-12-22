import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

import { staleBuildMessage } from '../src/build/stale.js';
import { SCHEMA_VERSION } from '../src/core/schema/analysis.js';

const dist = fileURLToPath(new URL('../dist/index.js', import.meta.url));

function schemaDir(...versions: number[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'comparanda-schema-'));
  for (const v of versions) writeFileSync(join(dir, `comparanda.v${v}.json`), '{}');
  return dir;
}

describe('a stale build', () => {
  it('is named when the checkout holds a newer schema version', () => {
    expect(staleBuildMessage(schemaDir(1, SCHEMA_VERSION + 1))).toMatch(/dist is stale.*npm run build/);
  });

  it('is silent when versions agree, or there is nothing to compare with', () => {
    expect(staleBuildMessage(schemaDir(1, SCHEMA_VERSION))).toBeUndefined();
    expect(staleBuildMessage(join(schemaDir(), 'absent'))).toBeUndefined();
  });

  it('agrees with the repository schema folder', () => {
    expect(staleBuildMessage(new URL('../schema/', import.meta.url))).toBeUndefined();
  });

  // Only where a build exists: CI tests before it builds.
  it.runIf(existsSync(dist))('does not describe this checkout\'s dist', async () => {
    const built = (await import(/* @vite-ignore */ pathToFileURL(dist).href)) as { SCHEMA_VERSION: number };
    expect(built.SCHEMA_VERSION, 'dist is stale. Rebuild: run `npm run build`').toBe(SCHEMA_VERSION);
  });
});
