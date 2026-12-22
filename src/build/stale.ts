/**
 * Catches a `dist` built from an older `src` than the checkout holds (#409).
 *
 * A stale build rejects the repository's own newer documents, and the error
 * blames the document. The emitted `schema/comparanda.v<N>.json` files are
 * committed with the source and published beside `dist`, so the build records
 * a fingerprint of the newest one (`tsup.config.ts`) and the CLI compares it
 * with what is on disk. That catches a newer version, and also a field added
 * within a version, which this repository does.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SCHEMA_VERSION } from '../core/schema/analysis.js';

const SCHEMA_FILE = /^comparanda\.v(\d+)\.json$/;

/** The newest emitted schema in `schemaDir`: its version and a fingerprint of its content, or `undefined`. */
export function newestSchema(schemaDir: URL | string): { version: number; fingerprint: string } | undefined {
  const dir = schemaDir instanceof URL ? fileURLToPath(schemaDir) : schemaDir;
  try {
    const version = Math.max(0, ...readdirSync(dir).map((n) => Number(SCHEMA_FILE.exec(n)?.[1] ?? 0)));
    if (version === 0) return undefined;
    // Line endings are normalised: a Windows checkout may rewrite them.
    const text = readFileSync(join(dir, `comparanda.v${version}.json`), 'utf8').replace(/\r\n/g, '\n');
    return { version, fingerprint: createHash('sha256').update(text).digest('hex') };
  } catch {
    return undefined; // no schema folder to compare with: say nothing rather than guess
  }
}

/**
 * The message to print if the schema in `schemaDir` is not the one this build was made from; otherwise `undefined`.
 * `builtFingerprint` is stamped in by the build and is unset when running from source.
 */
export function staleBuildMessage(
  schemaDir: URL | string,
  { supported = SCHEMA_VERSION, builtFingerprint = process.env.COMPARANDA_SCHEMA_FINGERPRINT }: {
    supported?: number;
    builtFingerprint?: string | undefined;
  } = {},
): string | undefined {
  const newest = newestSchema(schemaDir);
  if (newest === undefined) return undefined;
  const rebuild = 'Rebuild: run `npm run build`.';
  if (newest.version > supported) {
    return `dist is stale: it reads schema version ${supported}, but this checkout has version ${newest.version}. ${rebuild}`;
  }
  if (newest.version === supported && builtFingerprint !== undefined && newest.fingerprint !== builtFingerprint) {
    return `dist is stale: schema version ${supported} has changed since it was built. ${rebuild}`;
  }
  return undefined;
}
