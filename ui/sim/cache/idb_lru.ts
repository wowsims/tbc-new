import type { IDBPIndex } from 'idb';

/**
 * Deletes through an index on last access, oldest first: the entries last used at or before `olderThan` when it is set,
 * and at most `limit` of them when it is set. Resolves to the count deleted.
 */
export const deleteOldest = async (
	index: IDBPIndex<any, any, any, any, 'readwrite'>,
	{ olderThan, limit = Infinity }: { olderThan?: number; limit?: number },
): Promise<number> => {
	if (limit <= 0) return 0;
	let deleted = 0;
	let cursor = await index.openCursor(olderThan === undefined ? null : IDBKeyRange.upperBound(olderThan));
	while (cursor && deleted < limit) {
		await cursor.delete();
		deleted++;
		cursor = await cursor.continue();
	}
	return deleted;
};
