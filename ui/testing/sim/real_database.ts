import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Database } from '@sim/proto/database';
import { vi } from 'vitest';

/** The committed assets/database/db.json, for a test that needs the real items. The page's one Database, so it loads once per test file. */
export const loadRealDatabase = (): Promise<Database> => {
	const dbPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../assets/database/db.json');
	vi.stubGlobal('fetch', () => Promise.resolve({ json: () => Promise.resolve(JSON.parse(readFileSync(dbPath, 'utf8'))) }));
	return Database.get();
};
