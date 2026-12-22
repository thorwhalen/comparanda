/**
 * Catches a `dist` built from an older `src` than the checkout holds (#409).
 *
 * A stale build rejects the repository's own newer documents, and the error
 * blames the document. The emitted `schema/comparanda.v<N>.json` files are
 * committed with the source and published beside `dist`, so a version there
 * above the one this build reads means the build is behind.
 */
import { readdirSync } from 'node:fs';

import { SCHEMA_VERSION } from '../core/schema/analysis.js';

const SCHEMA_FILE = /^comparanda\.v(\d+)\.json$/;

/** The message to print if `schemaDir` holds a version this build cannot read; otherwise `undefined`. */
export function staleBuildMessage(schemaDir: URL | string, supported: number = SCHEMA_VERSION): string | undefined {
  let names: string[];
  try {
    names = readdirSync(schemaDir);
  } catch {
    return undefined; // no schema folder to compare with: say nothing rather than guess
  }
  const newest = Math.max(0, ...names.map((n) => Number(SCHEMA_FILE.exec(n)?.[1] ?? 0)));
  if (newest <= supported) return undefined;
  return `dist is stale: it reads schema version ${supported}, but this checkout has version ${newest}. Rebuild: run \`npm run build\`.`;
}
