import type { IDBPDatabase } from 'idb';

/** Runs `run` on a fresh connection and closes it after, also on a throw. */
export const withDb = async <Schema, T>(open: () => Promise<IDBPDatabase<Schema>>, run: (db: IDBPDatabase<Schema>) => Promise<T>): Promise<T> => {
	const db = await open();
	try {
		return await run(db);
	} finally {
		db.close();
	}
};
