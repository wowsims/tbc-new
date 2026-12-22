import type { Gear } from '@sim/proto/gear';

const gemsOf = (gear: Gear) => gear.getItemSlots().flatMap(slot => gear.getEquippedItem(slot)?.gems.flatMap(gem => (gem ? [gem] : [])) ?? []);

// The gems `gear` holds beyond `reference`'s, counted by name. The whole set counts as one, so a gem that only moves to
// another socket is not listed.
export const addedGemLabels = (gear: Gear, reference: Gear | null): string[] => {
	if (!reference) return [];
	const spare = new Map<number, number>();
	for (const { id } of gemsOf(reference)) spare.set(id, (spare.get(id) ?? 0) + 1);
	const added = new Map<string, number>();
	for (const { id, name } of gemsOf(gear)) {
		const left = spare.get(id) ?? 0;
		if (left > 0) spare.set(id, left - 1);
		else added.set(name, (added.get(name) ?? 0) + 1);
	}
	return [...added].map(([name, count]) => `${count}× ${name}`);
};

export interface BulkGemLineProps {
	gems: readonly string[];
}

export const BulkGemLine = ({ gems }: BulkGemLineProps) => (
	<span className="block text-xs text-muted" data-testid="bulk-gem-line">
		{gems.join(', ')}
	</span>
);
