import type { RankedItem } from './engine/rank';

export type ExportFlavor = 'token' | 'gear';

export type ExportPayload = { items: Array<{ id: number }> };

export function exportIdForRow(row: Pick<RankedItem, 'itemId' | 'source' | 'sources'>, flavor: ExportFlavor): number {
	if (flavor === 'gear') return row.itemId;
	for (const source of row.sources ?? [row.source]) {
		if (source.kind === 'token' && source.tokenId !== undefined) return source.tokenId;
	}
	return row.itemId;
}

export function exportPayload(rows: readonly RankedItem[], flavor: ExportFlavor): ExportPayload {
	const seen = new Set<number>();
	const items: Array<{ id: number }> = [];
	for (const row of rows) {
		if (row.owned === true) continue;
		const id = exportIdForRow(row, flavor);
		if (seen.has(id)) continue;
		seen.add(id);
		items.push({ id });
	}
	return { items };
}
