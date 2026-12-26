import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The text of a file by its path from the repository's root, for a test that holds a repeated value to its source. */
export const readRepoFile = (file: string) => readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..', file), 'utf8');
