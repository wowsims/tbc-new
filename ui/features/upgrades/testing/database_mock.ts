import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { UIDatabase } from '@generated/proto/ui';

type DatabaseModule = typeof import('@sim/proto/database');

const DB_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../assets/database/db.json');

export async function withTestDatabase(importOriginal: <T>() => Promise<T>): Promise<DatabaseModule> {
	const actual = await importOriginal<DatabaseModule>();
	const proto = UIDatabase.fromJson(JSON.parse(readFileSync(DB_PATH, 'utf8')), { ignoreUnknownFields: true });
	const db = new (actual.Database as unknown as new (proto: UIDatabase) => unknown)(proto);
	return { ...actual, Database: Object.assign(Object.create(actual.Database), { getSync: () => db }) };
}
