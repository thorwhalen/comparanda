import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { newestSchema, staleBuildMessage } from '../src/build/stale.js';
import { SCHEMA_VERSION } from '../src/core/schema/analysis.js';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));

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

  it('is named when the current version changed after the build', () => {
    const dir = schemaDir(SCHEMA_VERSION);
    const built = newestSchema(dir)!.fingerprint;
    expect(staleBuildMessage(dir, { builtFingerprint: built })).toBeUndefined();
    writeFileSync(join(dir, `comparanda.v${SCHEMA_VERSION}.json`), '{"added": true}');
    expect(staleBuildMessage(dir, { builtFingerprint: built })).toMatch(/has changed since it was built/);
  });

  it('ignores line endings', () => {
    const dir = schemaDir(SCHEMA_VERSION);
    writeFileSync(join(dir, `comparanda.v${SCHEMA_VERSION}.json`), '{\n}\n');
    const lf = newestSchema(dir)!.fingerprint;
    writeFileSync(join(dir, `comparanda.v${SCHEMA_VERSION}.json`), '{\r\n}\r\n');
    expect(newestSchema(dir)!.fingerprint).toBe(lf);
  });

  it('agrees with the repository schema folder', () => {
    expect(staleBuildMessage(new URL('../schema/', import.meta.url))).toBeUndefined();
  });

  // Only where a build exists: CI tests before it builds.
  it.runIf(existsSync(cli))('does not describe this checkout\'s dist', () => {
    const { fingerprint } = newestSchema(new URL('../schema/', import.meta.url))!;
    expect(readFileSync(cli, 'utf8').includes(fingerprint), 'dist is stale. Rebuild: run `npm run build`').toBe(true);
  });
});
